import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { getPersistedStateForPage } from "../messengerStatePersistence";
import { assertMessengerPrivacySubject } from "../messengerPrivacySubject";
import {
  getEventDedupeKey,
  type FacebookWebhookEvent,
} from "../webhookHelpers";
import { claimMessengerStagingRelay } from "../webhookReplayProtection";
import { getRedisClient } from "../redis";
import { toUserKey } from "../privacy";
import { assertMessengerGenerationOwnership } from "../workspaceEntitlementRuntime";
import type { WebhookIngressSubject } from "./webhookIngressQueue";

function configuredPage() {
  const page = process.env.LEADERBOT_STAGING_TEST_PAGE_ID;
  return page && /^\d{1,32}$/.test(page) ? page : undefined;
}
const endpoint =
  "https://leaderbot-v2-staging.shortcut-computerguy.workers.dev/internal/fly-messenger-test";
const kind = "fly-messenger-staging-test-v1";
const testMotion = "Laat de camera langzaam naar rechts bewegen.";
const maxWindowMs = 60 * 60 * 1000;
const trialOfferText = "Vraag mijn eenmalige testvideo";
const trialButton = /^owner-video:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const trialRunId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const messageId = z.string().trim().min(1).max(512);
const action = z.string().trim().min(1).max(80);
const eventSchema = z.object({
  sender: z.object({ id: z.string().regex(/^\d{1,32}$/) }),
  recipient: z.object({ id: z.string().regex(/^\d{1,32}$/) }),
  timestamp: z.number().int().positive(),
  message: z
    .object({
      mid: messageId,
      is_echo: z.literal(false).optional(),
      text: z.string().max(4000).optional(),
      sticker_id: z.never().optional(),
      quick_reply: z.object({ payload: action }).optional(),
      attachments: z
        .array(
          z.object({
            type: z.literal("image"),
            payload: z.object({
              url: z.string().url().startsWith("https://").max(4096),
            }),
          })
        )
        .min(1)
        .max(1)
        .optional(),
    })
    .optional(),
  postback: z.object({ mid: messageId.optional(), payload: action }).optional(),
  delivery: z.never().optional(),
  read: z.never().optional(),
  reaction: z.never().optional(),
  referral: z.never().optional(),
});
type RelayEvent = z.infer<typeof eventSchema>;

function matchesTester(subject: WebhookIngressSubject, sender?: string) {
  const pageId = configuredPage();
  const tester = process.env.LEADERBOT_STAGING_TEST_PSID;
  return Boolean(
    pageId &&
    tester &&
    /^\d{1,32}$/.test(tester) &&
    tester !== pageId &&
    sender === tester &&
    subject.pageId === pageId &&
    subject.userKey === toUserKey(tester)
  );
}

function withinTestWindow(timestamp: number, now = Date.now()) {
  const start = Date.parse(process.env.LEADERBOT_STAGING_TEST_FROM ?? "");
  const end = Date.parse(process.env.LEADERBOT_STAGING_TEST_UNTIL ?? "");
  return (
    start <= now &&
    now < end &&
    end - start <= maxWindowMs &&
    start <= timestamp &&
    timestamp < end &&
    timestamp <= now + 60_000
  );
}

/** v2's hyphenated alias and erase button must enter the usual Fly confirmation
 * flow. Never treat a request to erase as a confirmed deletion. */
export function normalizeTesterErase(
  event: FacebookWebhookEvent,
  subject: WebhookIngressSubject
): FacebookWebhookEvent {
  if (
    !matchesTester(subject, event.sender?.id) ||
    event.recipient?.id !== subject.pageId ||
    event.message?.is_echo
  )
    return event;
  const action = event.message?.quick_reply?.payload ?? event.postback?.payload;
  if (
    action !== "erase" &&
    event.message?.text?.trim().toLowerCase() !== "delete-my-data"
  )
    return event;
  return {
    sender: event.sender,
    recipient: event.recipient,
    timestamp: event.timestamp,
    message: { mid: event.message?.mid, text: "delete my data" },
  };
}

function ownerMode(subject: WebhookIngressSubject, timestamp: number) {
  const run = process.env.LEADERBOT_OWNER_VIDEO_RUN ?? "";
  const verified = process.env.LEADERBOT_OWNER_VIDEO_VERIFIED_PSID;
  if (process.env.LEADERBOT_OWNER_VIDEO_ENABLED !== "true" || !trialRunId.test(run) ||
      !matchesTester(subject, verified) || !withinTestWindow(timestamp) ||
      ![subject.workspaceId, subject.channelConnectionId, subject.bindingEpoch, subject.privacyEpoch]
        .every(value => Number.isSafeInteger(value) && value > 0)) return undefined;
  return run;
}

function ownerAction(event: FacebookWebhookEvent) {
  if (event.postback || event.message?.is_echo || event.message?.attachments?.length) return;
  const text = event.message?.text;
  const button = event.message?.quick_reply?.payload;
  if (!button && text === trialOfferText) return "offer";
  if (button && trialButton.test(button) && text === "Start testvideo") return "approve";
}

function eligibleEvent(
  input: unknown,
  subject: WebhookIngressSubject
): RelayEvent | undefined {
  if (!process.env.LEADERBOT_STAGING_TEST_PSID || subject.pageId !== configuredPage())
    return;
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return;
  const event = parsed.data;
  if (
    event.recipient.id !== subject.pageId ||
    !matchesTester(subject, event.sender.id) ||
    !withinTestWindow(event.timestamp) ||
    Boolean(event.message) === Boolean(event.postback)
  )
    return;
  if (
    event.message &&
    !event.message.text &&
    !event.message.attachments?.length &&
    !event.message.quick_reply
  )
    return;
  if (ownerAction(event)) return ownerMode(subject, event.timestamp) ? event : undefined;
  const payload =
    event.message?.quick_reply?.payload ?? event.postback?.payload;
  // Only the balance entry and the two v2 consent buttons may accompany the
  // controlled photo test. Legacy consent/deletion buttons remain on Fly.
  const buttonLabels: Record<string, string> = {
    consent: "akkoord",
    decline: "nee, bedankt",
    balance: "videosaldo",
  };
  const buttonLabel =
    payload && Object.hasOwn(buttonLabels, payload)
      ? buttonLabels[payload]
      : undefined;
  const buttonText = event.message?.text?.trim().toLowerCase();
  const testAction = Boolean(
    buttonLabel && (!buttonText || buttonLabel === buttonText)
  );
  if (payload && !testAction) return;
  if (testAction && event.message?.attachments?.length) return;
  if (
    !testAction &&
    !event.message?.attachments?.length &&
    event.message?.text !== testMotion &&
    !/^(?:saldo|videosaldo)$/i.test(event.message?.text?.trim() ?? "")
  )
    return;
  if (event.message?.attachments?.length && event.message.text?.trim()) return;
  return event;
}

async function hasCurrentConsent(
  subject: WebhookIngressSubject,
  event: RelayEvent
) {
  const state = await getPersistedStateForPage(
    event.sender.id,
    subject.pageId,
    subject
  );
  return state?.consentGiven === true && !state.pendingDeleteConfirm;
}

// The wrapper pins the destination across queue retries. Older Fly workers see
// no `entry` and cannot accidentally run a queued staging input locally.
export async function makeStagingTestDelivery(
  input: FacebookWebhookEvent,
  subject: WebhookIngressSubject
) {
  const event = eligibleEvent(input, subject);
  if (event && (await hasCurrentConsent(subject, event)))
    return { kind, event };
  // This exact test phrase must never become an image prompt on Fly, including
  // before consent or after the configured tester's pilot window has expired.
  if (
    matchesTester(subject, input.sender?.id) &&
    input.recipient?.id === subject.pageId &&
    (ownerAction(input) || (input.message?.text === testMotion && !input.message?.quick_reply)) &&
    !input.message?.is_echo &&
    !input.postback
  )
    return { object: "page", entry: [] };
  return undefined;
}

export function isStagingTestDelivery(
  input: unknown
): input is { kind: string; event: unknown } {
  return (
    typeof input === "object" &&
    input !== null &&
    "kind" in input &&
    input.kind === kind
  );
}

// A separate short-lived receipt proves that staging accepted an earlier test
// photo in this exact window and immutable subject scope. The receiver checks
// that the photo has actually been processed before it can quote any motion.
function pilotPhotoKey(subject: WebhookIngressSubject) {
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        subject.workspaceId,
        subject.channelConnectionId,
        subject.bindingEpoch,
        subject.privacyEpoch,
        subject.pageId,
        subject.userKey,
        process.env.LEADERBOT_STAGING_TEST_FROM,
        process.env.LEADERBOT_STAGING_TEST_UNTIL,
      ])
    )
    .digest("hex");
  return `leaderbot:photo-pilot:${fingerprint}`;
}

export async function deliverStagingTestEvent(
  input: unknown,
  subject: WebhookIngressSubject
) {
  const event = eligibleEvent(input, subject);
  const secret = process.env.LEADERBOT_STAGING_RELAY_SECRET;
  if (!event || !secret || secret.length < 32)
    throw new Error("Staging relay configuration or scope is unavailable");
  await assertMessengerGenerationOwnership(subject);
  await assertMessengerPrivacySubject(subject);
  if (!(await hasCurrentConsent(subject, event))) return;
  const key = getEventDedupeKey(event, subject.userKey, subject.pageId);
  if (!key) throw new Error("Staging relay event identity is unavailable");
  if (!(await claimMessengerStagingRelay(key, subject))) return;
  const redis = await getRedisClient();
  if (event.message?.text === testMotion) {
    const received = Number(await redis.get(pilotPhotoKey(subject)));
    if (
      !Number.isSafeInteger(received) ||
      received <= 0 ||
      received >= event.timestamp
    )
      return;
  }
  const run = ownerMode(subject, event.timestamp);
  const phase = ownerAction(event) ?? (event.message?.attachments?.length ? "photo" : event.message?.text === testMotion ? "motion" : undefined);
  const trial = run && phase ? {
    run, phase,
    scope: createHmac("sha256", secret).update("owner-video:" + run + ":" + pilotPhotoKey(subject)).digest("hex"),
    from: Date.parse(process.env.LEADERBOT_STAGING_TEST_FROM ?? ""),
    until: Date.parse(process.env.LEADERBOT_STAGING_TEST_UNTIL ?? ""),
  } : undefined;
  const body = JSON.stringify({
    ...(trial ? { ownerVideo: trial } : {}),
    object: "page",
    entry: [{ id: subject.pageId, messaging: [event] }],
  });
  const time = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret)
    .update(`${time}.${body}`)
    .digest("hex");
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    headers: {
      "content-type": "application/json",
      "x-leaderbot-relay-time": time,
      "x-leaderbot-relay-signature": `sha256=${signature}`,
    },
    body,
  });
  await response.body?.cancel();
  if (!response.ok)
    throw new Error("Staging relay did not acknowledge the event");
  if (event.message?.attachments?.length) {
    await redis.set(
      pilotPhotoKey(subject),
      String(event.timestamp),
      "EX",
      maxWindowMs / 1000,
      "NX"
    );
  }
}
