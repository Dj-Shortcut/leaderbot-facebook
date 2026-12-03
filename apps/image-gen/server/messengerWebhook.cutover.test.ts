import http from "node:http";
import { createHmac } from "node:crypto";
import express from "express";
import { test, afterEach, expect, vi } from "vitest";
import { bindTestHttpServer } from "./testHttpServer";
import {
  captureMetaWebhookRawBody,
  verifyMetaWebhookSignature,
} from "./_core/webhookSignatureVerification";
import { registerMetaWebhookRoutes } from "./_core/meta/webhookRoutes";
import { getEventDedupeKey } from "./_core/webhookHelpers";
import * as queue from "./_core/meta/webhookIngressQueue";

const page = "999479546582047";
const secret = "test-meta-key";
const selection = "local-selector-".repeat(4);
const sample = (mid: string) => ({
  sender: { id: "1002" },
  recipient: { id: page },
  timestamp: Date.now(),
  message: { mid, text: "hallo" },
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("production Messenger verifies original Meta bytes and authenticated selection before durable enqueue", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("FB_APP_SECRET", secret);
  vi.stubEnv("REDIS_URL", "redis://localhost.invalid:6379");
  vi.stubEnv("INGRESS_REQUIRE_ROUTER", "true");
  vi.stubEnv("INGRESS_SELECTOR_SECRET", selection);
  vi.stubEnv("LEADERBOT_CUTOVER_PAGE_ID", page);
  const enqueue = vi
    .spyOn(queue, "enqueueWebhookIngressDelivery")
    .mockResolvedValue();
  vi.spyOn(queue, "scheduleWebhookIngressDrain").mockImplementation(() => {});
  const app = express();
  app.use(express.json({ verify: captureMetaWebhookRawBody }));
  app.use("/facebook/webhook", verifyMetaWebhookSignature);
  registerMetaWebhookRoutes(app);
  const server = await bindTestHttpServer(http.createServer(app));
  try {
    const first = sample("message-one"),
      second = sample("message-two");
    const envelope = {
      object: "page",
      entry: [{ id: page, messaging: [first, second] }],
    };
    const post = async (
      payload: unknown,
      coord: string | null = "0:1",
      owner = "fly",
      wrong = false
    ) => {
      const body = JSON.stringify(payload, null, 2);
      const signature =
        "sha256=" +
        createHmac("sha256", secret)
          .update(wrong ? "changed" : body)
          .digest("hex");
      const time = String(Date.now());
      const proof = createHmac("sha256", selection)
        .update(
          [
            "leaderbot-cutover-selection-v1",
            owner,
            time,
            coord,
            signature,
          ].join("\n")
        )
        .digest("hex");
      const response = await fetch(
        "http://127.0.0.1:" + server.port + "/facebook/webhook",
        {
          method: "POST",
          body,
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": signature,
            ...(coord
              ? {
                  "x-leaderbot-select": coord,
                  "x-leaderbot-select-time": time,
                  "x-leaderbot-select-mac": proof,
                }
              : {}),
          },
        }
      );
      return response.status;
    };
    expect(await post(envelope)).toBe(200);
    expect(enqueue).toHaveBeenCalledWith("facebook", {
      object: "page",
      entry: [{ id: page, messaging: [second] }],
    });
    expect(getEventDedupeKey(second, second.sender.id, page)).toBe(
      "mid:message-two"
    );
    expect(await post(envelope, null)).toBe(403);
    expect(await post(envelope, "0:1", "cloudflare")).toBe(403);
    expect(await post(envelope, "0:1", "fly", true)).toBe(403);
    expect(
      await post({
        ...envelope,
        entry: [
          ...envelope.entry,
          { id: "111", messaging: [sample("foreign")] },
        ],
      })
    ).toBe(403);
    vi.stubEnv("LEADERBOT_CUTOVER_PAGE_ID", "1234");
    expect(await post(envelope, null)).toBe(403);
    vi.stubEnv("INGRESS_REQUIRE_ROUTER", "tru");
    expect(await post(envelope, null)).toBe(403);
    expect(enqueue).toHaveBeenCalledTimes(1);
  } finally {
    await server.close();
  }
});
