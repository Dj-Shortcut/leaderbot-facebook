import { createHash, createHmac } from "node:crypto";
import { getPersistedStateForPage } from "../messengerStatePersistence";
import { assertMessengerPrivacySubject } from "../messengerPrivacySubject";
import { assertMessengerGenerationOwnership } from "../workspaceEntitlementRuntime";
import { toUserKey } from "../privacy";
import {
  getEventDedupeKey,
  type FacebookWebhookEvent,
} from "../webhookHelpers";
import { claimV2Handoff } from "../webhookReplayProtection";
import type { WebhookIngressSubject } from "./webhookIngressPrivacy";

// Only transport is selected here. The ordinary Worker owns the button,
// quote, confirmation, credit admission and delivery.
const destination =
  "https://leaderbot-v2-staging.shortcut-computerguy.workers.dev/webhooks/messenger";
const kind = "messenger-v2-handoff-v1";
const uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const sourceOrQuote = new RegExp(`^(?:video|image-start|start):${uuid}$`);
const buttonTitles = new Map([
  ["video", "Maak video"],
  ["consent", "Akkoord"],
  ["cancel", "Annuleer"],
  ["image-start", "Maak afbeelding"],
  ["start", "Start video"],
]);
const descriptions = new Set([
  "Maak een afbeelding van een gele robot met een witte bloem.",
  "Laat de robot de bloem langzaam optillen.",
]);

type Handoff = { kind: typeof kind; event: FacebookWebhookEvent };
export function isV2Handoff(value: unknown): value is Handoff {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === kind &&
    "event" in value
  );
}

function scopeHash(scope: WebhookIngressSubject) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        scope.workspaceId,
        scope.channelConnectionId,
        scope.bindingEpoch,
        scope.privacyEpoch,
        scope.pageId,
        scope.userKey,
      ])
    )
    .digest("hex");
}

function deliveryMids(event: FacebookWebhookEvent): string[] | undefined {
  const mids = event.delivery?.mids;
  if (
    event.message ||
    event.postback ||
    event.reaction ||
    event.referral ||
    !Array.isArray(mids) ||
    !mids.length ||
    mids.length > 100 ||
    !mids.every(
      (mid): mid is string =>
        typeof mid === "string" &&
        mid.length > 0 &&
        mid.length <= 512 &&
        !/\s/.test(mid)
    )
  )
    return;
  return [...new Set(mids)].sort();
}

function eligible(event: FacebookWebhookEvent, scope: WebhookIngressSubject) {
  const owner = process.env.LEADERBOT_V2_CANARY_PSID;
  if (
    !owner ||
    !/^\d{1,32}$/.test(owner) ||
    scope.pageId !== "999479546582047" ||
    owner === scope.pageId ||
    event.sender?.id !== owner ||
    event.recipient?.id !== scope.pageId ||
    scope.userKey !== toUserKey(owner) ||
    process.env.LEADERBOT_V2_CANARY_SCOPE_SHA256 !== scopeHash(scope)
  )
    return false;
  const from = Date.parse(process.env.LEADERBOT_V2_CANARY_FROM ?? ""),
    until = Date.parse(process.env.LEADERBOT_V2_CANARY_UNTIL ?? "");
  const now = Date.now(),
    at = event.timestamp;
  if (
    !Number.isSafeInteger(at) ||
    !(
      from <= now &&
      now < until &&
      until - from <= 3_600_000 &&
      from <= at! &&
      at! < until &&
      at! <= now + 60_000
    )
  )
    return false;
  if (event.delivery) return Boolean(deliveryMids(event));
  const message = event.message;
  if (
    !message ||
    message.is_echo ||
    message.sticker_id ||
    message.attachments?.length ||
    event.reaction ||
    event.referral ||
    event.postback ||
    typeof message.mid !== "string" ||
    !message.mid.length ||
    /\s/.test(message.mid) ||
    message.mid.length > 512
  )
    return false;
  const choice = message.quick_reply?.payload;
  if (choice === undefined) return descriptions.has(message.text ?? "");
  if (choice.includes(":")) {
    if (!sourceOrQuote.test(choice)) return false;
  } else if (choice !== "video" && choice !== "consent" && choice !== "cancel")
    return false;
  return buttonTitles.get(choice.split(":", 1)[0]) === message.text;
}

/** Called per already verified Meta event, after the existing privacy admission. */
export async function makeV2Handoff(
  event: FacebookWebhookEvent,
  scope: WebhookIngressSubject
): Promise<Handoff | undefined> {
  if (!eligible(event, scope)) return;
  const state = await getPersistedStateForPage(
    event.sender!.id!,
    scope.pageId,
    scope
  );
  if (!state?.consentGiven || state.pendingDeleteConfirm) return;
  if (!event.delivery) {
    const key = getEventDedupeKey(event, scope.userKey, scope.pageId);
    if (!key || !(await claimV2Handoff(key, scopeHash(scope)))) return;
  }
  // Older drainers do not see a normal Meta entry here. They cannot start a second Fly job.
  return { kind, event };
}

export async function deliverV2Handoff(
  { event }: Handoff,
  scope: WebhookIngressSubject
) {
  if (!eligible(event, scope)) return;
  await assertMessengerGenerationOwnership(scope);
  await assertMessengerPrivacySubject(scope);
  const state = await getPersistedStateForPage(
    event.sender!.id!,
    scope.pageId,
    scope
  );
  if (!state?.consentGiven || state.pendingDeleteConfirm) return;
  const secret = process.env.LEADERBOT_STAGING_RELAY_SECRET;
  if (!secret || secret.length < 32 || secret === process.env.FB_APP_SECRET)
    throw Error("Missing app authentication for Messenger handoff");
  const mids = deliveryMids(event);
  if (!mids) {
    const key = getEventDedupeKey(event, scope.userKey, scope.pageId);
    if (!key || !(await claimV2Handoff(key, scopeHash(scope)))) return;
  }
  // Meta can batch multiple people. The original signed body was verified on Fly;
  // re-sign ONLY the admitted event, preserving its actual Meta mid, timestamp and payload.
  const m = event.message!;
  const body = JSON.stringify({
    object: "page",
    entry: [
      {
        id: scope.pageId,
        messaging: [
          {
            sender: { id: event.sender!.id },
            recipient: { id: scope.pageId },
            timestamp: event.timestamp,
            ...(mids
              ? { delivery: { mids } }
              : {
                  message: {
                    mid: m.mid,
                    text: m.text,
                    ...(m.quick_reply
                      ? { quick_reply: { payload: m.quick_reply.payload } }
                      : {}),
                  },
                }),
          },
        ],
      },
    ],
  });
  const seconds = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret)
    .update(`v2-messenger-handoff:${seconds}:${body}`)
    .digest("hex");
  const response = await fetch(destination, {
    method: "POST",
    body,
    redirect: "error",
    // An early receipt can wait for Meta's original 25-second Send API request.
    signal: AbortSignal.timeout(mids ? 32_000 : 6_000),
    headers: {
      "content-type": "application/json",
      "x-leaderbot-inbox-receipt": "v1",
      "x-leaderbot-handoff-signature": signature,
      "x-leaderbot-handoff-time": seconds,
    },
  });
  await response.body?.cancel();
  const receiptEvidence = mids
    ? "v2-delivery-checked:" +
      JSON.stringify([scope.pageId, event.sender!.id, mids])
    : "v2-inbox:meta:" + m.mid;
  const receipt = createHmac("sha256", secret)
    .update(receiptEvidence)
    .digest("hex");
  if (
    response.status !== 200 ||
    response.headers.get("x-leaderbot-inbox-receipt") !== receipt
  )
    throw Error(
      "Ordinary staging Messenger ingress did not acknowledge the event"
    );
}
