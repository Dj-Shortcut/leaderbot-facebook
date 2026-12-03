import express from "express";
import rateLimit from "express-rate-limit";
import { z, ZodError } from "zod";
import { facebookWebhookPayloadSchema } from "../webhookSchemas";
import { isWhatsAppWebhookPayload } from "../inbound/whatsappInbound";
import {
  enqueueWebhookIngressDelivery,
  isWebhookIngressQueueEnabled,
  processWebhookDeliveryInline,
  scheduleWebhookIngressDrain,
} from "./webhookIngressQueue";
import {
  metaWebhookRoutes,
  type MetaWebhookVerificationMode,
} from "./webhookPaths";
import { recordWebhookAckMetric } from "../observability";
import { safeLog } from "../logger";

const webhookVerificationQuerySchema = z.object({
  "hub.mode": z.literal("subscribe"),
  "hub.verify_token": z.string().min(1),
  "hub.challenge": z.string().min(1),
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

const webhookDeliveryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 1_000,
  standardHeaders: true,
  legacyHeaders: false,
});

const DEFAULT_WEBHOOK_INGRESS_ENQUEUE_TIMEOUT_MS = 450;

class WebhookIngressEnqueueTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`webhook ingress enqueue timed out after ${timeoutMs}ms`);
    this.name = "WebhookIngressEnqueueTimeoutError";
  }
}

function getConfiguredVerifyTokens(
  mode: MetaWebhookVerificationMode
): string[] {
  const sharedToken =
    process.env.META_VERIFY_TOKEN?.trim() ||
    process.env.FB_VERIFY_TOKEN?.trim();
  const tokens = [sharedToken];

  if (mode === "whatsapp") {
    tokens.push(process.env.WHATSAPP_VERIFY_TOKEN?.trim());
  }

  return tokens.filter((token): token is string => Boolean(token));
}

function getWebhookIngressEnqueueTimeoutMs(): number {
  const configured = Number(process.env.WEBHOOK_INGRESS_ENQUEUE_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0
    ? Math.floor(configured)
    : DEFAULT_WEBHOOK_INGRESS_ENQUEUE_TIMEOUT_MS;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      reject(new WebhookIngressEnqueueTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeout) {
      clearTimeout(timeout);
    }
  });
}

export function registerMetaWebhookRoutes(app: express.Express): void {
  const createVerificationHandler =
    (mode: MetaWebhookVerificationMode): express.RequestHandler =>
    (req, res) => {
      const parsedQuery = webhookVerificationQuerySchema.safeParse(req.query);
      const path = req.path;
      const configuredTokens = getConfiguredVerifyTokens(mode);

      safeLog("meta_webhook_verification_requested", { path });

      if (
        configuredTokens.length === 0 ||
        !parsedQuery.success ||
        !configuredTokens.includes(parsedQuery.data["hub.verify_token"])
      ) {
        safeLog("meta_webhook_verification_rejected", {
          level: "warn",
          path,
          hasConfiguredToken: configuredTokens.length > 0,
          hasMode: typeof req.query["hub.mode"] === "string",
          hasChallenge: typeof req.query["hub.challenge"] === "string",
        });
        return res.sendStatus(403);
      }

      safeLog("meta_webhook_verification_accepted", { path });
      return res
        .status(200)
        .type("text/plain")
        .send(parsedQuery.data["hub.challenge"]);
    };

  for (const route of metaWebhookRoutes) {
    app.get(route.path, webhookLimiter, createVerificationHandler(route.mode));
  }

  // Keep this dispatch branch local for now; it is the narrow seam for a later helper extraction.
  const handleWebhookPost: express.RequestHandler = async (req, res) => {
    const receivedAt = Date.now();
    safeLog("webhook_delivery_received", {
      path: req.path,
      contentLength: req.get("content-length") ?? null,
    });
    const ack = (channel: "facebook" | "whatsapp", mode: string) => {
      res.sendStatus(200);
      const ackMs = Date.now() - receivedAt;
      recordWebhookAckMetric(channel, mode, ackMs);
      safeLog("webhook_ack_sent", {
        channel,
        mode,
        ackMs,
      });
    };

    const enqueueOrFallback = async (channel: "facebook" | "whatsapp") => {
      try {
        await withTimeout(
          enqueueWebhookIngressDelivery(channel, req.body),
          getWebhookIngressEnqueueTimeoutMs()
        );
        ack(channel, "queued");
        scheduleWebhookIngressDrain();
      } catch (error) {
        if (error instanceof WebhookIngressEnqueueTimeoutError) {
          safeLog("webhook_durable_enqueue_timed_out", {
            level: "error",
            channel,
            error,
          });
          res.sendStatus(503);
          return;
        }

        safeLog("webhook_durable_enqueue_failed", {
          level: "error",
          channel,
          error,
        });
        if (process.env.NODE_ENV === "production") {
          res.sendStatus(503);
          return;
        }
        ack(channel, "inline_after_enqueue_failure");
        processWebhookDeliveryInline(channel, req.body);
      }
    };

    if (isWhatsAppWebhookPayload(req.body)) {
      safeLog("whatsapp_webhook_post_delivery_received");

      if (!isWebhookIngressQueueEnabled()) {
        if (process.env.NODE_ENV === "production") {
          res.sendStatus(503);
          return;
        }
        ack("whatsapp", "inline");
        processWebhookDeliveryInline("whatsapp", req.body);
        return;
      }

      await enqueueOrFallback("whatsapp");
      return;
    }

    try {
      facebookWebhookPayloadSchema.parse(req.body);
    } catch (error) {
      if (error instanceof ZodError) {
        safeLog("messenger_webhook_post_invalid_payload", { level: "warn" });
        res.status(400).json({ error: "Invalid webhook payload" });
        return;
      }

      throw error;
    }

    if (req.get("x-leaderbot-select") || process.env.INGRESS_REQUIRE_ROUTER) {
      try {
        // The normal raw-body middleware has already verified Meta's original
        // delivery signature. The independent proof selects a single queue item.
        const { selectedIngress, routerRequired } = await import("./cutover-selection.mjs");
        const required = routerRequired(process.env.INGRESS_REQUIRE_ROUTER);
        if (required && process.env.NODE_ENV === "production" && process.env.LEADERBOT_CUTOVER_PAGE_ID !== "999479546582047") {
          throw new Error("invalid-cutover-production-page");
        }
        req.body = await selectedIngress(req.body, {get: (name: string) => req.get(name) ?? null}, {
          secret: process.env.INGRESS_SELECTOR_SECRET,
          owner: "fly",
          page: process.env.LEADERBOT_CUTOVER_PAGE_ID,
          required,
        });
      } catch {
        res.sendStatus(403);
        return;
      }
    }

    safeLog("messenger_webhook_post_delivery_received");
    if (!isWebhookIngressQueueEnabled()) {
      if (process.env.NODE_ENV === "production") {
        res.sendStatus(503);
        return;
      }
      ack("facebook", "inline");
      processWebhookDeliveryInline("facebook", req.body);
      return;
    }

    await enqueueOrFallback("facebook");
  };

  for (const route of metaWebhookRoutes) {
    app.post(route.path, webhookDeliveryLimiter, handleWebhookPost);
  }
}
