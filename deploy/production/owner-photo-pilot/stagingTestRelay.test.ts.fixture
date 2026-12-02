import { createHmac } from "node:crypto";
import http from "node:http";
import express from "express";
import { bindTestHttpServer } from "./testHttpServer";
import { registerWebhookRuntime } from "./_core/runtime/webhookRuntime";
import { captureMetaWebhookRawBody } from "./_core/webhookSignatureVerification";
const httpFetch = globalThis.fetch;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redis: vi.fn(),
  admitPrivacy: vi.fn(),
  ownership: vi.fn(),
  assertOwnership: vi.fn(),
  assertPrivacy: vi.fn(),
  readState: vi.fn(),
  fly: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("./_core/redis", async original => ({
  ...(await original<typeof import("./_core/redis")>()),
  getRedisClient: mocks.redis,
  isRedisEnabled: () => true,
}));
vi.mock("./_core/messengerPrivacySubject", async original => ({
  ...(await original<typeof import("./_core/messengerPrivacySubject")>()),
  admitMessengerPrivacySubjectFromMetaEvent: mocks.admitPrivacy,
  assertMessengerPrivacySubject: mocks.assertPrivacy,
}));
vi.mock("./_core/workspaceEntitlementRuntime", async original => ({
  ...(await original<typeof import("./_core/workspaceEntitlementRuntime")>()),
  resolveMessengerGenerationOwnership: mocks.ownership,
  assertMessengerGenerationOwnership: mocks.assertOwnership,
}));
vi.mock("./_core/messengerStatePersistence", async original => ({
  ...(await original<typeof import("./_core/messengerStatePersistence")>()),
  getPersistedStateForPage: mocks.readState,
}));
vi.mock("./_core/messengerWebhook", () => ({
  processFacebookWebhookPayload: mocks.fly,
}));

// Keep the real HTTP ingress and durable enqueue; tests manually drain queued
// units so transport assertions happen in a deterministic order.
vi.mock("./_core/meta/webhookIngressQueue", async original => ({
  ...(await original<typeof import("./_core/meta/webhookIngressQueue")>()),
  scheduleWebhookIngressDrain: vi.fn(),
}));

import {
  enqueueWebhookIngressDelivery,
  processAuthenticatedFacebookIngressPayload,
  webhookIngressQueueTestHooks,
} from "./_core/meta/webhookIngressQueue";
import { claimWebhookReplayKey } from "./_core/webhookReplayProtection";

type Delivery = Parameters<
  typeof webhookIngressQueueTestHooks.processQueuedWebhookDelivery
>[0];
const page = "100000000000001";
const tester = "111111111111111";
const secret = "synthetic-relay-secret-never-used-outside-tests";
const photo = {
  message: {
    mid: "mid.photo",
    attachments: [
      {
        type: "image",
        payload: {
          url: "https://example.test/test-photo.jpg",
          privateExtra: "strip",
        },
      },
    ],
  },
};
const events = (id: string, extra: object, pageId = page) => ({
  sender: { id },
  recipient: { id: pageId },
  timestamp: Date.now(),
  ...extra,
});
const batch = (messaging: object[], id = page) => ({
  object: "page",
  entry: [{ id, privateEntryMetadata: "strip", messaging }],
});
const stored: Delivery[] = [];
async function processDelivery(index: number) {
  return webhookIngressQueueTestHooks.processQueuedWebhookDelivery(
    stored[index]!
  );
}

describe("Fly to staging Messenger relay", () => {
  beforeEach(() => {
    vi.stubEnv("LEADERBOT_STAGING_TEST_PAGE_ID", page);
    vi.clearAllMocks();
    stored.length = 0;
    vi.stubEnv(
      "LEADERBOT_STAGING_TEST_FROM",
      new Date(Date.now() - 120_000).toISOString()
    );
    vi.stubEnv(
      "LEADERBOT_STAGING_TEST_UNTIL",
      new Date(Date.now() + 20 * 60_000).toISOString()
    );
    vi.stubEnv("LEADERBOT_STAGING_TEST_PSID", tester);
    vi.stubEnv("LEADERBOT_STAGING_RELAY_SECRET", secret);
    vi.stubEnv("PRIVACY_PEPPER", "synthetic-test-pepper");
    vi.stubGlobal("fetch", mocks.fetch);
    const keys = new Map<string, string>();
    mocks.redis.mockResolvedValue({
      eval: async (_: string, n: number, ...args: string[]) => {
        stored.push(JSON.parse(args[n + 1]!) as Delivery);
        return 1;
      },
      set: async (key: string, value: string) => {
        if (keys.has(key)) return null;
        keys.set(key, value);
        return "OK";
      },
      get: async (key: string) => keys.get(key) ?? null,
    });
    mocks.admitPrivacy.mockResolvedValue(1);
    mocks.ownership.mockImplementation(async (pageId: string) => ({
      workspaceId: 1,
      channelConnectionId: 2,
      bindingEpoch: 3,
      pageId,
    }));
    mocks.readState.mockResolvedValue({ consentGiven: true });
    mocks.fetch.mockImplementation(
      async () => new Response(null, { status: 204 })
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("routes only the consented tester photo, signs a minimal single-event body and reserves the normal replay key", async () => {
    const other = events("222222222222222", {
      message: { mid: "mid.other", text: "other user" },
    });
    const own = events(tester, photo);
    vi.stubEnv("FB_APP_SECRET", "meta-fixture");
    const app = express();
    app.use(express.json({ verify: captureMetaWebhookRawBody }));
    registerWebhookRuntime(app);
    const server = await bindTestHttpServer(http.createServer(app));
    const raw = JSON.stringify(batch([other, own]));
    try {
      const ingress = await httpFetch(`${server.baseUrl}/facebook/webhook`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": `sha256=${createHmac("sha256", "meta-fixture").update(raw).digest("hex")}`,
        },
        body: raw,
      });
      expect(ingress.status).toBe(200);
      expect(stored).toHaveLength(2);
    } finally {
      await server.close();
    }
    await processDelivery(0);
    await processDelivery(1);
    expect(mocks.fly).toHaveBeenCalledTimes(1);
    expect(mocks.fly.mock.calls[0]?.[0].entry[0].messaging).toEqual([other]);
    const [url, options] = mocks.fetch.mock.calls[0]!;
    const body = JSON.parse(options.body);
    const headers = options.headers;
    expect(url).toBe(
      "https://leaderbot-v2-staging.shortcut-computerguy.workers.dev/internal/fly-messenger-test"
    );
    expect(body).toEqual({
      object: "page",
      entry: [
        {
          id: page,
          messaging: [
            {
              ...own,
              message: {
                mid: "mid.photo",
                attachments: [
                  {
                    type: "image",
                    payload: { url: "https://example.test/test-photo.jpg" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(headers["x-hub-signature-256"]).toBeUndefined();
    expect(headers["x-leaderbot-relay-time"]).toMatch(/^\d{10}$/);
    expect(headers["x-leaderbot-relay-signature"]).toBe(
      `sha256=${createHmac("sha256", secret).update(`${headers["x-leaderbot-relay-time"]}.${options.body}`).digest("hex")}`
    );
    expect(options.redirect).toBe("error");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(await claimWebhookReplayKey("mid:mid.photo")).toBe(false);
  });

  it("pins the destination on timeouts and configuration changes and never invokes the ordinary Fly reply", async () => {
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo)])
    );
    mocks.fetch.mockRejectedValueOnce(new Error("timeout"));
    await expect(processDelivery(0)).rejects.toThrow("timeout");
    vi.stubEnv("LEADERBOT_STAGING_TEST_PSID", "");
    await expect(processDelivery(0)).rejects.toThrow("scope");
    vi.stubEnv("LEADERBOT_STAGING_TEST_PSID", tester);
    await processDelivery(0);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.fetch.mock.calls[0]![1].body).toBe(
      mocks.fetch.mock.calls[1]![1].body
    );
    expect(mocks.fly).not.toHaveBeenCalled();
  });
  it("never forwards failed admission, declined consent, erasure, non-user events or an internally generated message", async () => {
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([
        events(tester, {
          message: { mid: "mid.echo", is_echo: true, text: "echo" },
        }),
        events(tester, { read: { watermark: 1 } }),
        events(tester, { postback: { payload: "GDPR_DELETE_CONFIRM" } }),
        events(tester, {
          message: { mid: "mid.erase", text: "wis mijn gegevens" },
        }),
      ])
    );
    const otherPage = "333333333333333";
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo, otherPage)], otherPage)
    );
    mocks.readState.mockResolvedValue({ consentGiven: false });
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo)])
    );
    for (let i = 0; i < stored.length; i++) await processDelivery(i);
    mocks.readState.mockResolvedValue({ consentGiven: true });
    await processAuthenticatedFacebookIngressPayload(
      batch([events(tester, photo)])
    );
    expect(mocks.fly).toHaveBeenCalledTimes(7);
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo)])
    );
    mocks.readState.mockResolvedValue({
      consentGiven: true,
      pendingDeleteConfirm: true,
    });
    await processDelivery(6);
    mocks.assertPrivacy.mockRejectedValueOnce(new Error("erased subject"));
    await expect(processDelivery(6)).rejects.toThrow("erased subject");
    mocks.admitPrivacy.mockRejectedValueOnce(new Error("unavailable"));
    await expect(
      enqueueWebhookIngressDelivery("facebook", batch([events(tester, photo)]))
    ).rejects.toThrow("unavailable");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("preserves a previously claimed Fly event and rejects HTTP failures and missing credentials", async () => {
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([
        events(tester, photo),
        events(tester, {
          postback: { mid: "mid.button", payload: "balance" },
        }),
      ])
    );
    expect(await claimWebhookReplayKey("mid:mid.photo")).toBe(true);
    await processDelivery(0);
    vi.stubEnv("LEADERBOT_STAGING_RELAY_SECRET", "");
    await expect(processDelivery(1)).rejects.toThrow("configuration");
    vi.stubEnv("LEADERBOT_STAGING_RELAY_SECRET", secret);
    mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(processDelivery(1)).rejects.toThrow("acknowledge");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fly).not.toHaveBeenCalled();
  });
  it("keeps Fly erasure controls local, normalizes the tester-only alias and admits only the v2 consent buttons", async () => {
    const control = (text: string, payload: string) =>
      events(tester, {
        message: { mid: `mid.${payload}`, text, quick_reply: { payload } },
      });
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([
        control("Akkoord", "consent"),
        control("Nee, bedankt", "decline"),
        control("verwijder mijn data", "consent"),
        control("Akkoord", "GDPR_CONSENT_AGREE"),
        events(tester, {
          message: { mid: "mid.delete", text: "delete-my-data" },
        }),
        events(tester, { postback: { mid: "mid.erase", payload: "erase" } }),
        events(tester, {
          message: { mid: "mid.delete.nl", text: "verwijder mijn gegevens" },
        }),
        events(tester, {
          postback: {
            mid: "mid.erase.confirm",
            payload: "GDPR_DELETE_CONFIRM",
          },
        }),
        events("222222222222222", {
          message: { mid: "mid.other.delete", text: "delete-my-data" },
        }),
      ])
    );
    for (let i = 0; i < stored.length; i++) await processDelivery(i);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    const localEvents = mocks.fly.mock.calls.map(
      args => args[0].entry[0].messaging[0]
    );
    expect(
      localEvents.map(e => e.message?.text ?? e.postback?.payload)
    ).toEqual([
      "verwijder mijn data",
      "Akkoord",
      "delete my data",
      "delete my data",
      "verwijder mijn gegevens",
      "GDPR_DELETE_CONFIRM",
      "delete-my-data",
    ]);
  });
  it("never forwards events outside the explicit test period or oversized or ambiguous photos", async () => {
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([
        { ...events(tester, photo), timestamp: Date.now() - 3 * 60_000 },
        events(tester, { message: { ...photo.message, mid: "x".repeat(513) } }),
        events(tester, {
          message: {
            ...photo.message,
            attachments: [
              {
                type: "image",
                payload: { url: "https://example.test/" + "a".repeat(4096) },
              },
            ],
          },
        }),
        events(tester, {
          message: {
            ...photo.message,
            attachments: [
              ...photo.message.attachments,
              ...photo.message.attachments,
            ],
          },
        }),
        events(tester, {
          message: { ...photo.message, text: "paid instruction" },
        }),
        events(tester, { postback: { payload: "buy" } }),
        events(tester, { postback: { payload: "start:abc" } }),
      ])
    );
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo)])
    );
    vi.stubEnv(
      "LEADERBOT_STAGING_TEST_UNTIL",
      new Date(Date.now() - 1).toISOString()
    );
    await expect(processDelivery(7)).rejects.toThrow("scope");
    vi.stubEnv(
      "LEADERBOT_STAGING_TEST_UNTIL",
      new Date(Date.now() + 2 * 3600_000).toISOString()
    );
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([events(tester, photo)])
    );
    for (const i of [0, 1, 2, 3, 4, 5, 6, 8]) await processDelivery(i);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("never turns the literal motion into an image prompt on a fresh user or outside the pilot; only forwards it after staging accepts the earlier photo", async () => {
    const motionText = "Laat de camera langzaam naar rechts bewegen.";
    const motion = (mid: string, timestamp: number) => ({
      ...events(tester, { message: { mid, text: motionText } }),
      timestamp,
    });
    const now = Date.now();
    await enqueueWebhookIngressDelivery(
      "facebook",
      batch([
        motion("m1", now - 10),
        { ...events(tester, photo), timestamp: now - 5 },
        motion("m2", now - 6),
        motion("m3", now),
      ])
    );
    await processDelivery(0);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.fly).not.toHaveBeenCalled();
    await processDelivery(1);
    await processDelivery(2);
    await processDelivery(3);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(mocks.fetch.mock.calls[1]![1].body).entry[0].messaging[0]
        .message.text
    ).toBe(motionText);
    mocks.readState.mockResolvedValue({ consentGiven: false });
    await enqueueWebhookIngressDelivery("facebook", batch([motion("m4", now)]));
    vi.stubEnv("LEADERBOT_STAGING_TEST_UNTIL", new Date(now - 1).toISOString());
    await enqueueWebhookIngressDelivery("facebook", batch([motion("m5", now)]));
    for (const i of [4, 5])
      expect(stored[i]!.payload).toEqual({ object: "page", entry: [] });
  });
});
