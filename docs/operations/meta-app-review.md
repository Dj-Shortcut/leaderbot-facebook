# Meta App Review notes

Last reviewed: 2026-09-11.

This note records the current Meta App Review impact for the public Leaderbot
Messenger surface served directly by `apps/image-gen`. The repository owner's
personal OpenClaw Page is separate, pairing-only and outside the Leaderbot
customer review path. Keep this file aligned with customer Messenger runtime
behavior before enabling broader public traffic or adding capabilities.
The personal Page uses a separate Meta app, callback and credential set; do not
mix it into the owner-bot review or subscription behavior.

## Ordinary v2 Messenger button rehearsal

The production callback remains `https://leaderbot-fb-image-gen.fly.dev/facebook/webhook`. The proposed staging handoff forwards the actual customer's quick-reply payload and message ID to `/webhooks/messenger` on `leaderbot-v2-staging`. The same Worker code handles the public button, asks for motion, quotes one video turn and accepts the matching quote confirmation. It requires the existing Page messaging permission. Customer Facebook Login is unnecessary.

For an attended rehearsal, first pass the protected Fly release checks, install the matching staging revision and verify both services have the separate relay key. Set the same UTC `LEADERBOT_V2_CANARY_FROM` and `LEADERBOT_V2_CANARY_UNTIL` on each side for at most one hour. On Fly pin `LEADERBOT_V2_CANARY_PSID` and the SHA-256 of the current `[workspaceId,channelConnectionId,bindingEpoch,privacyEpoch,pageId,userKey]` JSON array in `LEADERBOT_V2_CANARY_SCOPE_SHA256`; staging retains its one-sender allowlist. Keep identifiers and key material in the service settings. The only two free-text rehearsal inputs are **Maak een afbeelding van een gele robot met een witte bloem.** and **Laat de robot de bloem langzaam optillen.** Use the genuine quick replies as displayed. Acknowledgment authenticates the exact durable inbox receipt. Both sides verify the original privacy scope or the configured staging recipient. Test the complete flow with provider doubles first. Obtain a fresh explicit authorization before confirming a real fal render. Revoke the window after the rehearsal. Production routes, WhatsApp, billing and deletion remain on Fly during the rehearsal.

## Permission posture

- Required Messenger/Page capability: Facebook Page Messenger direct messages.
- Expected permission family: Page messaging access such as `pages_messaging`.
- Messenger end users never sign in. There is no Facebook Login step in the
  Messenger journey, and no login is a condition for using the bot or for a
  purchase.
- The separate operator web login exists so the business owner can reach the
  billing admin procedures. It requests `public_profile` only. It connects no
  Page, provisions no workspace, and is not a customer, SaaS or checkout
  requirement. Signing in can still create or refresh that person's own user
  record; the admin procedures stay gated on the admin role.
- Do not request `user_posts`, `user_friends`, social graph access, or profile
  scraping permissions for the current bot.
- Do not expand Meta permission scope without explicit product and policy
  approval.

## Current Messenger capabilities

### Credits quick reply (deployed; reply adjustment pending)

Messenger photo menus include a **Credits** quick reply. Its encoded `credits`
input, or typed `credits` / `/credits` / `saldo`, reads the current consented
Page/user/privacy scope and displays free daily/monthly availability and premium
credits after existing reservations. It remains available during image work and
preserves the pending photo/edit context. Unavailable balances are reported as
unavailable, never as zero. This starts no provider work, reserves no credits,
and changes no payment, consent or entitlement. Existing Meta messaging
permissions suffice; consent/deletion controls and checkout buttons are unchanged.

Pending follow-up: balance replies, including unavailable-balance replies, send
plain text without another **Credits** quick reply. This stops the button from
reappearing after each balance request. The entry in ordinary photo menus and
typed balance commands remain available. Verify this behavior in Messenger after
deployment; it does not introduce prompt suggestions or new permissions.

Photo-conversation budget admission failures now explain the unavailable bot
budget and retained credits, without suggesting that an immediate retry fixes it.
The owner-requested configuration disables the extra global daily/monthly and
per-user daily USD limits; the owner manages dollar budgets at the API provider.
Free allowances and paid-credit admission remain enforced. Protected deployment
[35133964382](https://github.com/Dj-Shortcut/leaderbot-facebook/actions/runs/35133964382)
passed; independent readback confirmed the corrected runtime on all four started
Machines and healthy endpoints. The owner confirmed the Credits button returns
the balance. Paid-image admission and the pending reply adjustment still need
their respective live checks.

### Owner customer-test control (deployed; user journey pending)

An existing Messenger administrator can use `/testklant aan|uit|status` after
consent to test the ordinary quota/credit/budget path while retaining admin
rights. This only changes metadata in that exact Page/user/privacy scope.
It grants no credits and requires Mollie Test Mode when enabling. Ordinary
users cannot operate it. No additional Meta permission is requested. Protected
[deployment 35073398659/1](https://github.com/Dj-Shortcut/leaderbot-facebook/actions/runs/35073398659)
and independent all-Machine/read-only activation checks passed on 2026-09-16.
See [operator instructions](owner-customer-test-mode.md). The actual checkout,
verified paid webhook, credit grant and delivered image remain a separate gate.

### Bounded Test exposure — deployed, user journey pending

The deployed configuration enables the existing one-time credit flow in Mollie
Test Mode for every eligible Messenger user, without a tester registry, personal
approval or customer login. The offer remains EUR 4.99 for eight non-expiring
medium-quality image credits. Consent, the user-initiated response window,
free-quota exhaustion, exact user/Page/privacy scope and provider budgets still
apply; no new Meta permission or customer portal is introduced.

Protected operator run
[34581138362/2](https://github.com/Dj-Shortcut/openclaw-facebook/actions/runs/34581138362/attempts/2)
committed the initial Test processing activation at epoch 2 and verified cleanup.
Independent readback after deployment `35073398659/1` confirmed all four Fly
Machines on the reviewed runtime, Test-only flags, empty retired tester pins,
and commercial/outbox authorization at the same epoch 2. The original operator
activation was retained; this release made no payment or grant. The signed
`app.leaderbot.live` browser handoff, explicit confirmation, trusted Test payment,
exactly-once grant and delivered paid edit still require the demo evidence below.
No successful end-to-end Test payment or live-money enablement is claimed.

Later frontend releases retain the original committed operator activation and
its reviewed immutable artifact/predecessor, request and initial epoch 1→2
anchor; they do not enable payment processing again. Each protected deployment
still checks the current runtime
and payment safety prerequisites afresh.

| Capability                          | User-visible behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Review/demo notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Permission impact                                                                                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Text replies                        | User sends a Page DM and receives a normal Leaderbot assistant reply from the tenant runtime. Operational/fallback copy and attachment context use the workspace/channel language.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Demo with a user-initiated DM and response within the Messenger response window; verify Dutch and English workspace/channel settings without invoking OpenClaw.                                                                                                                                                                                                                                                                                                                                          | No extra permission beyond Page messaging; the language is workspace/channel configuration and does not require profile lookup.                                          |
| Processing consent                  | Image and assistant-content processing is gated on either an unambiguous explicit typed grant or a delivered consent notice followed by a positive postback/text reply. The notice uses persistent `Ik ga akkoord` / `Nee bedankt` postbacks; if Messenger rejects that template, Leaderbot immediately attempts the typed-consent notice as plain text. Questions, refusals, uncertain wording, and ordinary typo-neighbour words never grant consent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Demo the `Ik ga akkoord` and `Nee bedankt` postbacks plus typed consent. Verify the prompt-delivery marker is written only after Messenger accepts either the controls or plain-text fallback, short replies expire after 15 minutes, consent postbacks remain eligible for a fallback after handler failure, and refusal stays blocked without presenting the consent actions again.                                                                                                                    | No extra permission or webhook field; uses the existing Page messaging and `messaging_postbacks` surface.                                                                |
| Prompt-first image generation       | User sends a natural-language image prompt and receives a generated image.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Demo one text-to-image prompt, quota exhaustion copy, and Graph API send failure handling.                                                                                                                                                                                                                                                                                                                                                                                                               | No extra Meta permission beyond Page messaging; provider cost is controlled by runtime quotas/budgets.                                                                   |
| One-time premium image credits      | Reviewed bounded Test exposure; execution pending and actual Machines still checkout-off. After protected activation and deployment, all eligible Messenger users may use this flow without tester registration or customer login. Live billing remains disabled. Only when the free daily image quota is exhausted and the user's separately scoped premium wallet is empty, Leaderbot remains provider-silent and explains the exact free reset plus a no-purchase alternative. It may offer one one-time **EUR 4.99** purchase for **8 non-expiring medium-quality premium image credits**, with no subscription, renewal, mandate, automatic top-up, or overage. The CTA opens a short-lived, signed, single-use `app.leaderbot.live` capability. No Mollie payment is created until the user explicitly confirms on the browser page. Declining creates no checkout and makes no image-provider call. The browser return grants no credits; credits are granted only after the trusted Mollie webhook verifies the payment. | Required E2E evidence remains pending: demo exhaustion with both the free allowance and premium wallet empty, the reset/no-purchase copy, decline, expired/replayed capability, explicit browser confirmation, canceled/failed payment, return without grant, delayed/replayed trusted webhook, and exactly-once grant. Confirm that the CTA is sent only in a user-initiated eligible Messenger conversation under Meta's 24-hour messaging-window policy; an exhausted quota never widens eligibility. | Uses the existing Page messaging permission and a Messenger URL action. No payment credentials are collected in Messenger and no additional Meta permission is expected. |
| Source-photo edit                   | User sends an image and asks for an edit/restyle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Demo a user-uploaded image, retained source-image handling, and generated output delivery.                                                                                                                                                                                                                                                                                                                                                                                                               | Uses Messenger media payload URLs delivered by the webhook; no profile/photo-library permission requested.                                                               |
| Multi-photo composition             | User sends two to four photos, sees a channel-neutral `Samenvoegen` action rendered as a Messenger pill, and describes how the photos should become one image.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Demo both one-message and sequential uploads, the instruction prompt, the four-photo cap, quota exhaustion before provider work, and deletion of every stored source.                                                                                                                                                                                                                                                                                                                                    | Uses the same Messenger media attachment payloads and Page messaging permission as a single-photo edit; no new permission is requested.                                  |
| Optional photo memory               | Disabled by default. If enabled later, user must explicitly consent before retaining a source photo for reuse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Keep disabled until consent copy, privacy copy, and deletion proof are approved. Demo opt-in, withdrawal, and retention expiry before enabling.                                                                                                                                                                                                                                                                                                                                                          | No additional Meta permission expected; do not infer consent from upload alone.                                                                                          |
| Audio transcription                 | User voice/audio attachments can be transcribed when enabled and budgeted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Demo quota/budget exhaustion before provider call and privacy-safe logs.                                                                                                                                                                                                                                                                                                                                                                                                                                 | Uses Messenger media attachment payloads from Page DMs only.                                                                                                             |
| Tenant ingress safety state         | No new user-facing feature. `apps/image-gen` verifies the receiving Page, resolves one workspace and stores work only in that tenant/binding partition; unavailable identity or queue state fails closed while `delete-my-data` remains routable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Demo duplicate delivery, binding reassignment/disconnect, queue outage and deletion routing without OpenClaw or a gateway bridge. Redis keys and logs remain tenant-scoped and contain no raw identifiers or message content.                                                                                                                                                                                                                                                                            | Operational implementation only; no additional Meta permission or webhook field is required.                                                                             |
| Generated video output              | Flagged owner-bot beta: after consent, a user can ask in natural language to animate the latest uploaded or generated photo. The bot queues one bounded photo-to-video attempt and returns a generated MP4. Uploaded Messenger videos remain unsupported input. No subscription or purchased-image credit is required or consumed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Keep disabled until the exact server-owned provider/model/size/duration policy, per-user quota, global attempt cap, priced spend caps, durable scoped URL, deletion race, timeout, retry, Graph delivery failure, and localized copy are demonstrated.                                                                                                                                                                                                                                                   | No extra permission beyond Page messaging is expected; the input photo is an existing Messenger attachment and the output is sent as a Messenger video attachment.       |
| Delivered-image failure suppression | No new user-facing feature. Once Messenger has durably delivered a generated image, a later failure in post-delivery bookkeeping no longer produces a generation-failure reply for that request; the conversation settles like a normal success. A send that Messenger only accepted (message ID recorded, delivery receipt still pending) and every failure before delivery keep the localized failure copy: with its `Nieuwe afbeelding` retry action in the conversation, and as plain text without an action when a queued job is dead-lettered after exhausting retries.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Demo a delivered image whose post-delivery bookkeeping fails: exactly one image, no failure copy after it, no second generation, and no extra credit or quota consumption. Then demo a paid send with only a pending delivery receipt and a provider failure before delivery, and confirm the localized failure copy still arrives with its retry action in the conversation, and as plain text from a dead-lettered job.                                                                                | No additional Meta permission or webhook field; uses the existing Page messaging surface and the Messenger delivery receipt already consumed as paid delivery proof.     |
| Delete my data                      | User can send `delete my data` or `verwijder mijn data`; deletion also remains available by email.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Demo cost ledger, generated assets, retained source images, face-memory state, and completion marker deletion in production-equivalent state.                                                                                                                                                                                                                                                                                                                                                            | Supports Meta data-deletion expectations; Meta-controlled Messenger history remains managed by Meta.                                                                     |

## Emoji, sticker replies and courtesy (prepared locally)

- Standalone emoji and short Dutch/English thanks receive a brief social reply.
  Negative emoji invite a correction; no social reply starts generation or uses credits.
- Messenger likes may arrive as image attachments with a message-level `sticker_id`.
  These and explicit stickers are acknowledgements, including replies to generated
  photos. `reply_to` alone never reclassifies a genuine photo upload.
- Clicked `reaction` events use their own deduplication identity, preserve the
  existing image, and reply only with prior processing consent and an already
  open response window. Removal events stay silent. Reactions never grant
  consent, reopen a response window, or select a paid action.
- While waiting for initial processing consent, Messenger holds only the text
  and up to four photo references for a fixed 15 minutes (32 KB text maximum).
  It tells the user about this temporary hold. Photos are not downloaded or
  analysed before consent. After consent, the input is atomically claimed once
  and passed through the normal image, face-memory, quota and delivery paths.
  A separate owner/Page/privacy-epoch-scoped Redis key has a fixed absolute
  expiry; regular conversation state never contains this raw pending input.
  Refusal and pending erasure commit together; scoped erasure also deletes it.
  State normalization strips the old embedded representation before any rewrite.
  Its TTL also expires abandoned input
  after a rollback because older state writers never touch this separate key.
  Routing claims keep the input until success. A failed attempt releases its
  claim and asks the user to click Agree again before the original expiry;
  abandoned claims expire after five minutes, keeping the same operation ID.
  Expired claims accept photos on a repeated typed agreement. If routing succeeds
  but its completion write fails, the claim stays held until its lease expires.
  A concurrent consent grant routes the incoming event normally. Photos attached
  to typed agreement join earlier input; the agreement caption is not a prompt.
  Optional hold/accept notices cannot prevent the actual consent/resume path.
  Oversized requests get explicit guidance rather than silent truncation.
- Before release, verify the Page subscription includes `message_reactions` and
  demonstrate both actual clicked reactions and Messenger like stickers on a
  generated photo. This local change does not prove subscription or deployment.
- Roll back through the protected release path to the reviewed predecessor.
  The separate pending-input keys retain their original maximum 15-minute TTL;
  no data migration is needed. Do not release the original PR #541 state-embedded
  storage: the consent-input recovery fix is required before the combined release.
  No schema, credit policy, provider model, or secret changes are needed.

## Review demo checklist

Public quick-start actions contain only new image, edit photo and privacy.
The video beta is not advertised in these shared actions. Natural-language
video requests still require the enabled feature flag and the exact allowed
user and Page binding before any provider work.

Before requesting review or changing public access, record:

1. Webhook verification and signed POST delivery.
2. A user-initiated text reply.
3. Persistent consent postbacks on Messenger Android, iOS, and Web, plus the
   explicit typed fallback when controls are unavailable.
4. Conservative typed-consent variants, questions, refusals, uncertainty, a
   stale short reply, and a rejected Messenger control delivery.
5. A GDPR postback handler failure that still produces the normal safe
   fallback instead of being classified as an intentionally silent payload.
6. Prompt-first text-to-image generation.
7. Source-photo edit with durable image delivery.
8. Multi-photo composition from both a single multi-attachment message and
   sequential uploads, including the `Samenvoegen` pill and four-photo cap.
9. Localized quota exhaustion with both the free daily allowance and premium
   wallet empty. Verify provider silence, the exact reset and no-purchase
   alternative, and the one-time EUR 4.99 offer for 8 non-expiring
   medium-quality premium image credits with no subscription, renewal, mandate,
   automatic top-up, or overage.
10. The quota CTA only inside a user-initiated Meta-eligible 24-hour response
    window. Verify the short-lived signed single-use `app.leaderbot.live`
    capability, refusal without Mollie checkout or image-provider call,
    explicit browser confirmation before Mollie payment creation, no grant from
    the browser return, and exactly one grant after the trusted Mollie webhook.
    For the owner-directed Test Mode activation, no customer login or manual
    tester registration is required. Test two distinct eligible Messenger users
    through the same CTA: each automatically signed link, payment and credit
    grant must remain bound to its own user, Page binding and privacy epoch.
    A second user's browser session must not redirect the first user's grant.
    Keep the current EUR 4.99 / 8-credit offer and all response-window, consent,
    quota, budget and payment-worker gates. This checklist describes required
    evidence, not a claim that Test Mode is already deployed or verified.
11. Delete-my-data behavior with production-equivalent state.
12. Public `/privacy`, `/terms`, and `/data-deletion` routes.
13. Confirmation that the pre-redaction inbound logger receives metadata only:
    no raw PSIDs, prompts, tokens, customer messages, payload values, attachment
    URLs, message ids, referrals, or uploaded/generated content.
14. Before enabling the video flag, a photo-to-video request plus quota,
    spend-cap, timeout, provider failure, delivery failure, retention, and
    delete-my-data behavior on Messenger Android, iOS, and Web. The first demo
    audience is restricted by pseudonymous user-key and exact owner Page-binding
    allowlists. Record owner approval of the documented residual provider
    retention boundary for a create timeout before a job id is returned.

15. A delivered generated image whose post-delivery bookkeeping fails: the
    delivered image stays the only response, no generation-failure copy
    follows, and no second generation, credit, or quota consumption occurs.
    Repeat with a paid send that has only a pending delivery receipt and with a
    provider failure before delivery, and confirm the localized failure copy
    still arrives: with its `Nieuwe afbeelding` retry action in the
    conversation, and as plain text without an action when a queued job is
    dead-lettered after exhausting retries.

## Change policy

For every new Messenger capability:

- Document the user-visible behavior and demo steps here.
- State whether new Meta permissions are required.
- Keep the implementation behind feature flags or owner-pilot controls until review
  and legal/privacy copy are ready.
- Preserve webhook verification, request signatures, response-window behavior,
  quota enforcement, GDPR deletion, and privacy-safe observability.

## Metadata-only conversation evaluation (candidate)

The proposed operator evaluator adds no Messenger permissions or customer-facing
flow. After existing consent it applies a few rules to the currently processed
message and records only categories, outcome flags and request IDs. It does not
retain conversation text or media and does not initiate messages or generation.
Technical collection and coverage limits are documented in
[Conversation evaluation](conversation-evaluation.md). Runtime activation still
requires the protected production release and consented smoke verification.


## Contextual photo assistant (not yet enabled)

The optional contextual layer allows ordinary replies, creative discussion and
clarification using recent messages and up to four images within the same
consented Page/user conversation. It keeps a prior generated image available
when the user uploads another image. No additional Meta permissions or profile
access are requested. Credits and commercial messages remain server-controlled.

Demonstrate: generated animal + uploaded person + “voeg samen”; criticism without
a new generation; descriptive captions and later references; a creative question;
missing-source clarification; new-image reset; and delete-my-data including
retained image cleanup. Use synthetic photos or explicitly consented test media.
The bounded history/retention, provider-cost and rollout contract is documented
in [Photo conversation](photo-conversation.md). Do not claim this experience is
live based on mocked tests alone. The [2026-09-16 synthetic model evaluation](photo-conversation-evaluation-2026-09-16.md)
passed 20 authored text/vision scenarios with separate semantic review. This
closes that bounded interpretation check; it does not replace the protected
activation/readback or Messenger delivery and rendered-image demonstrations above.
