import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FacebookWebhookEvent } from "../webhookHelpers";
import { toUserKey } from "../privacy";
import { makeV2Handoff, deliverV2Handoff } from "./v2MessengerHandoff";
const { state, ownership, privacy, claim } = vi.hoisted(() => ({
  state: vi.fn(),
  ownership: vi.fn(),
  privacy: vi.fn(),
  claim: vi.fn(),
}));
vi.mock("../messengerStatePersistence", () => ({
  getPersistedStateForPage: state,
}));
vi.mock("../workspaceEntitlementRuntime", () => ({
  assertMessengerGenerationOwnership: ownership,
  resolveMessengerGenerationOwnership: async (pageId: string) => ({
    workspaceId: 1,
    channelConnectionId: 2,
    bindingEpoch: 3,
    pageId,
  }),
}));
vi.mock("../messengerPrivacySubject", () => ({
  assertMessengerPrivacySubject: privacy,
  admitMessengerPrivacySubjectFromMetaEvent: async () => 4,
}));
vi.mock("../webhookReplayProtection", () => ({ claimV2Handoff: claim }));
const owner = "123456",
  page = "999479546582047",
  mid = "m.native.example";
const source = "11111111-2222-4333-8444-555555555555";
const appSecret = "synthetic-transport-key-for-tests-only";
function event(): FacebookWebhookEvent {
  return {
    sender: { id: owner },
    recipient: { id: page },
    timestamp: Date.now(),
    message: {
      mid,
      text: "Maak video",
      quick_reply: { payload: "video:" + source },
    },
  };
}
function subject() {
  return {
    workspaceId: 1,
    channelConnectionId: 2,
    bindingEpoch: 3,
    privacyEpoch: 4,
    pageId: page,
    userKey: toUserKey(owner),
  };
}
describe("ordinary Messenger staging handoff", () => {
  beforeEach(() => {
    vi.stubEnv("PRIVACY_PEPPER", "test-only-local-user-salt");
    vi.stubEnv("LEADERBOT_V2_CANARY_PSID", owner);
    vi.stubEnv(
      "LEADERBOT_V2_CANARY_SCOPE_SHA256",
      createHash("sha256")
        .update(JSON.stringify([1, 2, 3, 4, page, toUserKey(owner)]))
        .digest("hex")
    );
    vi.stubEnv(
      "LEADERBOT_V2_CANARY_FROM",
      new Date(Date.now() - 10000).toISOString()
    );
    vi.stubEnv(
      "LEADERBOT_V2_CANARY_UNTIL",
      new Date(Date.now() + 300000).toISOString()
    );
    vi.stubEnv("LEADERBOT_STAGING_RELAY_SECRET", appSecret);
    state.mockResolvedValue({ consentGiven: true });
    claim.mockResolvedValue(true);
    ownership.mockResolvedValue(undefined);
    privacy.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("keeps non-owner, stale, privacy, payment and unknown inputs on Fly", async () => {
    const e = event(),
      s = subject();
    for (const input of [
      { ...e, sender: { id: "777" } },
      { ...e, recipient: { id: "777" } },
      { ...e, timestamp: Date.now() - 3_600_000 },
      { ...e, message: { mid, text: "verwijder mijn data" } },
      { ...e, message: { ...e.message, is_echo: true } },
      { ...e, message: { mid, text: "Koop", quick_reply: { payload: "buy" } } },
      { ...e, message: { mid, text: "extraordinary" } },
    ]) {
      expect(await makeV2Handoff(input, s)).toBeUndefined();
    }
    expect(
      await makeV2Handoff(e, { ...s, privacyEpoch: s.privacyEpoch + 1 })
    ).toBeUndefined();
    expect(claim).not.toHaveBeenCalled();
    state.mockResolvedValueOnce({
      consentGiven: true,
      pendingDeleteConfirm: true,
    });
    expect(await makeV2Handoff(e, s)).toBeUndefined();
    vi.stubEnv("LEADERBOT_V2_CANARY_PSID", "");
    expect(await makeV2Handoff(e, s)).toBeUndefined();
  });
  it("posts the same real mid, text, action and time to the ordinary signed webhook; verifies its durable receipt", async () => {
    const e = event(),
      s = subject(),
      handoff = await makeV2Handoff(e, s);
    expect(handoff).toBeDefined();
    const signed = (v: string) =>
      createHmac("sha256", appSecret).update(v).digest("hex");
    const send = vi
      .fn()
      .mockResolvedValueOnce(new Response("OK"))
      .mockResolvedValueOnce(
        new Response("OK", {
          headers: {
            "x-leaderbot-inbox-receipt": signed("v2-inbox:meta:" + mid),
          },
        })
      );
    vi.stubGlobal("fetch", send);
    await expect(deliverV2Handoff(handoff!, s)).rejects.toThrow(/acknowledge/);
    await deliverV2Handoff(handoff!, s);
    expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
    const [url, options] = send.mock.calls[0];
    expect(url).toBe(
      "https://leaderbot-v2-staging.shortcut-computerguy.workers.dev/webhooks/messenger"
    );
    expect(JSON.parse(options.body)).toEqual({
      object: "page",
      entry: [{ id: page, messaging: [e] }],
    });
    expect(options.headers["x-leaderbot-handoff-signature"]).toBe(
      signed(
        `v2-messenger-handoff:${options.headers["x-leaderbot-handoff-time"]}:${options.body}`
      )
    );
    expect(privacy).toHaveBeenCalledWith(s);
    expect(ownership).toHaveBeenCalledWith(s);
    state.mockResolvedValue({ consentGiven: false });
    await deliverV2Handoff(handoff!, s);
    expect(send).toHaveBeenCalledTimes(2);
    state.mockResolvedValue({ consentGiven: true });
    claim.mockResolvedValue(false);
    expect(await makeV2Handoff(e, s)).toBeUndefined();
  });

  it("copies scoped delivery IDs without taking Fly's replay slot, accepting only a receipt for that batch", async () => {
    const e: FacebookWebhookEvent = {
      sender: { id: owner },
      recipient: { id: page },
      timestamp: Date.now(),
      delivery: {
        mids: ["z-native", "a-native", "z-native"],
        seq: 27,
        watermark: Date.now(),
      },
    };
    for (const invalid of [
      { ...e, sender: { id: "777" } },
      { ...e, recipient: { id: "777" } },
      { ...e, message: event().message },
      { ...e, delivery: { watermark: Date.now() } },
      { ...e, delivery: { mids: ["id with spaces"] } },
    ])
      expect(await makeV2Handoff(invalid, subject())).toBeUndefined();
    const copy = await makeV2Handoff(e, subject());
    expect(copy).toBeDefined();
    const { webhookIngressQueueTestHooks } =
      await import("./webhookIngressQueue");
    const payload = { object: "page", entry: [{ id: page, messaging: [e] }] };
    const units =
      await webhookIngressQueueTestHooks.createFacebookIngressDeliveries(
        payload,
        true
      );
    expect(units.map(unit => unit.payload)).toEqual([payload, copy]);
    const expected = createHmac("sha256", appSecret)
      .update(
        "v2-delivery-checked:" +
          JSON.stringify([page, owner, ["a-native", "z-native"]])
      )
      .digest("hex");
    const send = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(null, {
          headers: { "x-leaderbot-inbox-receipt": expected },
        })
      );
    vi.stubGlobal("fetch", send);
    await expect(deliverV2Handoff(copy!, subject())).rejects.toThrow(
      /acknowledge/
    );
    await deliverV2Handoff(copy!, subject());
    expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
    expect(
      JSON.parse(send.mock.calls[0][1].body).entry[0].messaging[0]
    ).toEqual({
      sender: { id: owner },
      recipient: { id: page },
      timestamp: e.timestamp,
      delivery: { mids: ["a-native", "z-native"] },
    });
    expect(claim).not.toHaveBeenCalled();
  });
});
