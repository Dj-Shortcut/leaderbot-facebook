# Leaderbot Messenger Image Bot

Leaderbot is an owner-operated commercial image bot for Facebook Messenger.
People create and edit images through natural-language messages. Each user gets
a bounded free daily allowance; the commercial experiment will offer optional
one-time purchases of premium image credits after that allowance is exhausted.

There is one business owner and one controlled runtime, not a SaaS platform for
other bot owners. The target product has no subscription, automatic renewal,
mandate, automatic top-up, or usage overage.

## Product direction

```text
Owner Facebook Page
        |
        v
Meta webhook -> Leaderbot runtime -> conversation layer
                                      |            |
                                      v            v
                              free daily quota   paid wallet
                                      \            /
                                       image provider
                                             |
                                             v
                                        Messenger
```

The paid wallet and checkout are not live product claims yet. The active
runtime is the direct Messenger bot; the repository still retains only the
reviewed migration and drain paths needed to retire historical portal,
subscription, and OpenClaw state safely. See
[`docs/operations/todo.md`](docs/operations/todo.md) for the only active plan.

## Repository layout

- `apps/image-gen`: active Messenger runtime, image pipeline, state, quota,
  privacy, storage, Mollie foundations, and minimal web surfaces.
- `apps/image-gen/storage-proxy`: bounded Cloudflare R2 storage service.
- `deploy/production`: reviewed production manifest and rollback metadata.
- `docs`: architecture, setup, security, operations, and legal runbooks.
- `src` and the root npm package: retained OpenClaw compatibility code awaiting
  retirement. Active plugin development and dependency upgrades belong to
  [openclaw-facebook-messenger](https://github.com/Dj-Shortcut/openclaw-facebook-messenger).
- `deploy/fly-gateway`: legacy personal OpenClaw gateway; retirement-only.

Develop the Cloudflare Worker, Messenger conversations, media, shared contracts and public web pages in [leaderbot-v2](https://github.com/Dj-Shortcut/leaderbot-v2). This repository still owns the live Fly callback, its existing data and protected releases. Make compatibility, recovery and migration changes here until those responsibilities transfer. The gateway and standalone OpenClaw plugin retain their own lifecycle.

### Dependency ownership

- Update the standalone OpenClaw plugin in `openclaw-facebook-messenger`, which
  has its own Dependabot configuration. Do not duplicate its routine version
  bumps in this repository's root package.
- Update Leaderbot dependencies in `apps/image-gen` here; its Dependabot groups
  remain enabled.
- The root Dependabot configuration allows security updates while
  `open-pull-requests-limit: 0` disables routine version updates. Automatic
  security-fix PRs also require GitHub's separate security-updates setting. Root tooling
  changes needed by this repository can still be made explicitly. Removing its
  dependencies, compatibility code or release workflows remains part of the
  retirement work in `docs/operations/todo.md`.

## Core guarantees

- Meta webhook verification and raw-body request signatures are validated.
- Replay protection and queue deduplication prevent duplicate work.
- Conversation, quota, media, purchases, and deletion are scoped to a
  pseudonymous Messenger user and exact Page binding.
- Raw PSIDs, prompts, customer messages, access tokens, and payment credentials
  are not logged.
- Image generation remains behind user admission and global spend controls.
- `delete-my-data` fences late work and removes eligible user data.
- Paid credits will be granted only after trusted Mollie payment verification,
  never from a browser return alone.

## Current user experience

- prompt-first text-to-image;
- natural-language source-photo editing;
- multi-photo composition;
- consent and deletion flows;
- free image quota with balance notices;
- Messenger rendering of channel-neutral conversation actions.

The next commercial milestone, after direct-runtime production proof, is a
quota-exhaustion action that opens a signed one-time Mollie checkout and grants
premium credits to that exact Messenger user. Recurring billing is explicitly
outside the target product.

## Local development

Requirements:

- Node.js 24 or newer;
- pnpm 10.28.1 for `apps/image-gen`;
- Redis for queue, replay, quota, and privacy-store integration tests;
- MySQL for billing and migration integration paths.

Install and validate the active application:

```bash
pnpm install --dir apps/image-gen --lockfile-dir apps/image-gen --frozen-lockfile
pnpm --dir apps/image-gen check
pnpm --dir apps/image-gen test
pnpm --dir apps/image-gen build
```

Start development:

```bash
pnpm --dir apps/image-gen dev
```

Environment configuration starts in
[`apps/image-gen/.env.example`](apps/image-gen/.env.example) and the operational
shortlist in
[`docs/operations/ENV_SHORTLIST.md`](docs/operations/ENV_SHORTLIST.md). Never
commit production secrets.

Root/plugin validation remains separate from product validation during the
extraction:

```bash
npm ci
npm run test:plugin
npm run build
npm run openclaw:validate
npm run pack:dry
```

CI classifies exact changed paths. Product contracts always run; expensive
image-gen and migration suites run only when their source boundary changes;
plugin packaging has its own path-scoped lane. Tests for retained gateway
recovery run in Production contract CI without starting or deploying a gateway.

## Documentation

The documentation uses explicit status boundaries. Read the active operational
state first; transitional and target documents must not be treated as evidence
that a feature is live.

Use the following vocabulary consistently when adding or reviewing documentation:

- **Active** means the supported production path; its evidence and gates belong
  in the active operational backlog.
- **Active or migration-gated** means the supported path exists, but a documented
  migration gate still constrains its rollout; the gate must be named in the
  table or linked runbook.
- **Implemented, exposure-gated** means the code path exists, but deployment,
  configuration, or launch evidence still prevents public use.
- **Target** means planned or incomplete work; it is not evidence of a live
  feature.
- **Transitional**, **frozen**, or **retirement-only** means retained solely for
  migration, compatibility, data drain, or safe removal. It must not acquire
  new product dependencies.
- **Not exposed** means the product deliberately does not offer the surface; it
  is an explicit exclusion, not planned work.

| Status | Documents | Meaning |
| --- | --- | --- |
| Active state | [Operations backlog](docs/operations/todo.md), [production readiness](docs/production-readiness.md), [deployment and rollback](docs/operations/production-deployments.md) | Current gates, evidence, and executable operational procedures. |
| Current architecture and policy | [Architecture](docs/architecture.md), [Meta App Review](docs/operations/meta-app-review.md), [security](docs/security/SECURITY.md), [billing operations](docs/BILLING_RUNBOOK.md), [cancellation and refund policy](docs/CANCELLATION_REFUND_POLICY.md), [storage and retention](docs/storage-proxy-r2.md) | Current boundaries and policies; implementation or production status is stated explicitly in each document. Meta App Review covers the public `apps/image-gen` Messenger surface and must change with visible Messenger behavior or permissions. |
| Transitional or release-specific | [OpenClaw setup](docs/setup.md), [ClawHub listing](docs/clawhub-listing.md), [ClawHub release preparation](docs/clawhub.md) | Retained for the legacy plugin and its extraction/release path, not the active Leaderbot runtime path. |

Documentation is current-state only. Git history is the archive for removed
product plans and completed incident detail. Do not copy historical run notes
into active procedures.

## Production changes

Production releases use reviewed immutable artifacts and the protected workflow
described in
[`docs/operations/production-deployments.md`](docs/operations/production-deployments.md).
Do not use an ad-hoc Fly deploy or database migration as the normal release
path.

OpenClaw and its gateway remain in this repository only until the standalone
plugin release path and the direct Leaderbot traffic migration are proven.
Their presence is not evidence that OpenClaw remains a Leaderbot dependency.
