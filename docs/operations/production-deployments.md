# Production deployments

Production has one owner: the reviewed Git repository through the manually
dispatched `Deploy production` GitHub Actions workflow. `fly deploy` may replace
or update Machines. Operators never use `fly machine run` as a deployment or
migration shortcut. Temporary Machines are permitted only in two protected
workflows: the schema workflow's one no-DNS snapshot-restore Machine, and the
bounded staged-hostname repair described below. Neither exception permits an
ad-hoc application deployment or schema change.
The schema workflow's fixed integrity check runs as its isolated Machine's entrypoint with
networking disabled in MySQL and automatic restart disabled. The workflow reads
structured exit evidence from the exact Machines API endpoint; a stopped
Machine alone is not success. It retains the Machine until verification, then
the existing unconditional cleanup removes the Machine and restored volume.
This restore test uses no SSH or Machine-exec credential.
The separate hostname-repair workflow may start one attested, sleep-only,
auto-destroying Machine with no services or volumes and no DNS registration.
Its bounded SSH probe and cleanup are restricted to the exact staged-hostname
repair procedure; it must leave the running application baseline unchanged.

## Ownership model

```text
reviewed main commit
  -> protected production approval
  -> trusted, attested artifact
  -> reviewed immutable digest in the manifest
  -> one app-specific deploy token and canonical fly.toml
  -> deploy one selected app
  -> strict drift, Meta callback, health, and readiness checks
```

The contract lives in `deploy/production/apps.json`. It records the Fly app,
config file, process groups, desired scale, Machine ownership rule, service
check, reviewed rollback-image allowlist, and Meta callback expectations.
`npm run production:validate` checks the repository contract in PR CI. The
production workflow checks live drift before and after every deploy.
The shared validation job installs the pinned pnpm toolchain once and uses the
image-gen lockfile for the Actions dependency cache; the image-gen release
step therefore reuses packages without changing the immutable artifact or
production approval gates.

### Repository rename and historical artifact signatures

The canonical repository is `Dj-Shortcut/leaderbot-facebook`, GitHub repository
ID `1238456123`, owned by account ID `78924184`. The previous name
`Dj-Shortcut/openclaw-facebook` remains the signing identity of images built
before the rename; a repository redirect does not rewrite those certificates.

`reviewedArtifactRepositories` pins that identity per exact trusted image.
`verify-production-artifact-attestation.mjs` fetches bundles from the canonical
repository after checking its immutable ID and owner, then uses the explicitly
reviewed signing name for offline-bundle signature verification. It verifies the
certificate's repository/owner IDs, exact source commit, main ref, hosted runner
and builder workflow before accepting the result. New artifacts must record the
name under which they were signed. Do not replace historical names globally or
accept an arbitrary alias when verification fails. The same checks cover the
selected release and its rollback artifact.

The current Test proof and original activation readback use the canonical API
name and require both returned repository objects to carry that same immutable
repository ID. The original operator request, audit fingerprint, source commit
and execution epoch remain unchanged. A rename never authorizes another
activation or edits to financial rows.

### Credit readiness without the retired customer portal

With legacy sales (`MOLLIE_BILLING_ENABLED`) disabled, credit startup and
`/readyz` do not require a workspace buyer-profile attestation or the legacy
`PORTAL_HANDOFF_TOKEN_SECRET`. Preserve the existing
`BILLING_PROFILE_EVIDENCE_HMAC_SECRET`: despite its historical name, it also
signs credit reservation recovery evidence and remains required.
Credit checkout uses its dedicated signed capability; it never sends a user
through a portal login. Legacy sales, if explicitly enabled on a retained
compatibility deployment, still require their original profile and keys.

The existing authenticated operator `billingAdmin.enableSchedulerTenant` action
initializes missing, commercially disabled payment controls only when legacy
sales are disabled, before applying
its audited activation with the expected execution epoch. Do not create a fake
consumer attestation to initialize credit processing. No customer login or new
management UI is required; this retains the existing operator-only authority.

The separately approved Test-only alternative is the manually dispatched
`enable-image-gen-test-payments.yml` workflow on reviewed `main`, protected by
the `production` environment and the same image-gen deployment concurrency
lock. It is not a public endpoint and does not create an admin session or
change Facebook permissions. The workflow accepts the reviewed operator image,
its exact source commit, the manifest-pinned initial UUID request ID, and
expected execution epoch 1 (resulting epoch 2). These inputs must match the
reviewed immutable activation anchor before any SSH command.
It resolves the owner workspace from the reviewed configuration; it never
registers individual testers.

The operator bundle `dist/enable-test-payments.cjs` must come from the trusted,
attested runtime artifact whose digest and source are reviewed in the manifest.
The workflow extracts and hashes that bundle, copies it to a run-scoped
temporary path on the exact verified running app Machine, verifies its hash,
and invokes it once using that Machine's existing restricted runtime database
connection. This reuses the deployment probe's temporary-bundle pattern; it
does not deploy the candidate application, copy database credentials to the
runner, or use the migration provisioner. Persist the exact operator image,
artifact source, extracted bundle hash and running image alongside the workflow
source and deployment identity in the transactional audit and replay fingerprint;
the short-lived GitHub evidence artifact is not the durable audit.

Before the existing scheduler transaction can enable processing, the command
requires Test Mode, the exact pinned owner workspace, prepared drain,
notifications and reconciliation, and closed legacy sales, live billing,
checkout and paid image use. It requires the persisted owner/admin and records
explicit protected-workflow actor/run/source/deployment metadata in the audit;
operator authority must not be represented as a fabricated browser login.
Current ownership, existing control and four registered lanes, epoch and
work-state checks must pass before mutation. Missing registration is rejected,
not created by this action. Failed billing outbox items and notification dead
letters both block initial activation.
No provider request or credit grant is made by the command.

Retain its metadata-only outcome and cleanup evidence. An SSH timeout, missing
result, or cleanup failure after dispatch is not proof that the transaction
rolled back. Never rerun the mutation with a changed request ID, workflow
run/attempt/source or executable provenance, and never retry it automatically.
Normally retain the successful operator receipt before dispatching deployment.
If the response is lost, preserve the original request: the same protected
deployment's read-only `prove`/`consume` steps can recover its committed audit
and exact control/lane epochs before any Fly apply. This does not require an
independent recovery command. An unsuccessful workflow conclusion alone does
not invalidate a transaction that durably committed. Temporary bundle
removal is always attempted and verified. A successful operator action is only
processing activation: checkout/paid-use flags remain off, and the later
protected exposure deploy must still perform its fresh same-run account,
runtime, database, readiness and rollback checks before a user can test payment.

The reviewed audit-preflight follow-up uses
`inspectCommittedTestPaymentActivation` inside the existing
`image-gen-credit-test-proof.mjs` `prove` and `consume` steps. Before deployment,
both steps must read the original committed audit, require the enabled Test
execution epoch and all four matching lanes, and verify the original request,
fingerprint, owner and operator/executable provenance. This is read-only recovery
of evidence, not another enable operation. Missing or inconsistent committed
state blocks deployment before Fly apply. Protected execution of this follow-up remains pending;
do not substitute a new request or treat its code review as production proof.

The reviewed immutable `creditTestActivation.operator` anchor records
`operatorImage`, `artifactSourceSha`, `runtimeImage`, `deploymentIdentity`,
`requestId`, `previousEpoch: 1` and `epoch: 2`. Request
`8a62f93d-e092-4dd8-82ca-9e77bdd89d54` committed the initial Test activation
at epoch 2 in protected run
[34581138362/2](https://github.com/Dj-Shortcut/openclaw-facebook/actions/runs/34581138362/attempts/2).
The anchor was reviewed before this execution. Retain it unchanged across later
frontend and runtime releases; changing the desired release must not require
another enable action.
The pinned request and initial epoch prevent a later disable/re-enable from
being accepted as the original activation, even with the same executable and
predecessor. Do not change the request or epochs to make that later state pass.
The original audit is compared with this anchor, while current settled runtime,
database principal, account/session and readiness checks remain fresh and
separate for every deployment.

That successful operator run used workflow source
`108379291f6cb59b196f078621ca51f3addd3cde`, operator image
`sha256:c54c1fd026e281ada8f88ecb1acc0a26d48e736b3874d3e7aeb70dc2c64efe5f`
from artifact source `479e43d17aab852ea6b4bbfd6b03c4eac15eb797`, and bundle
SHA-256 `4ff44ff41de899b0ebece69d9beccb943e6d60a482513863a481ca1210441208`.
The unchanged running predecessor was
`sha256:f2fa9d60e1fca02c09cb2764981a7134e908f2e33f127eb0e54e77030b4a7a4b`
/ `deploy-34496956631-1`. The run's `test-payment-operator-evidence.json` has SHA-256
`96e407ac273acfb3b387f63e98e28c2bf6a10838624057f2954eb4d360b2c3c4` and records
`success=true`, `committed=true`, `stage=complete`, `outcome=committed`,
`baselineUnchanged=true`, `remoteRemoved=true` and `containerRemoved=true`.
Attempt 1 stopped at `stage=baseline`, `outcome=not_started`, before upload or
activation dispatch; no cause is established by that redacted result.

This proves only the operator's initial processing activation and cleanup.
The separate deployment, its fresh protected `prove`/`consume` checks, public
Test checkout exposure, and payment-to-credit-to-delivered-edit journey remain
open. The existing Machines still have checkout and paid image use disabled;
live and legacy billing remain off. Do not repeat the operator for the next
frontend artifact; retain the original committed provenance above.

This does not remove the audited payment execution controls, worker lanes and
heartbeats, notification checks, credential generation identity, spend caps,
or credit schema/privilege checks. Do not delete old handoff secrets or financial
records until their retained work is drained or retired under its own runbook.
Verify both startup and `/readyz` on the reviewed image; a code change alone is
not proof of activation, credit delivery, or a successful payment test. Rollback
must use the reviewed 0018 image/config and retain payment recovery workers.

### Owner Page token rotation

The reviewed image-gen runtime contains
`dist/rotate-facebook-page-token.cjs` for one bounded owner operation after
Meta rotates the token of the already connected Page. It is not a Page-connect
flow and cannot create, reconnect, or switch a binding. Before running it, use
approved metadata-only inspection to record the current workspace ID, owner
member user ID, channel-connection ID, binding epoch, and Page ID. Verify in
Meta that the replacement token belongs to that same Page and has the required
Messenger permissions; the command deliberately makes no Graph request.

Run the artifact only from the exact reviewed runtime in an approved operator
shell that already has its normal `DATABASE_URL` and `JWT_SECRET`. Disable
shell tracing, provide the replacement token without placing it in command
arguments or shell history, and set these process-only inputs:

- `FACEBOOK_PAGE_TOKEN_ROTATE_CONFIRM=rotate-exact-page-token`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_WORKSPACE_ID`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_ACTOR_USER_ID`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_CONNECTION_ID`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_BINDING_EPOCH`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_APPROVAL_REFERENCE`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_PAGE_ID`;
- `FACEBOOK_PAGE_TOKEN_ROTATE_ACCESS_TOKEN`.

Execute `node dist/rotate-facebook-page-token.cjs`, then unset every rotation
input in that shell. Success is one JSON line with event
`facebook_page_token_rotated` and only workspace/binding metadata. The raw
token is sealed before storage, removed from the child-process environment,
and excluded from output and the transactional audit record. Only an exact
`owner` membership is accepted. A changed Page, connection ID, binding epoch,
disconnected/missing binding, concurrent fence loss, or audit failure rolls
back and fails closed. The operation preserves the connection ID, Page ID,
binding epoch, display name, and recorded scopes; it only stores the new sealed
token, restores the binding status to `connected`, and records the rotation
time. If delivery verification fails, do not change the binding: repeat the
same fenced operation with the retained previous token or another reviewed
same-Page token.

Every workflow job that can receive a Fly API token installs the same reviewed
`flyctl` binary without a remote setup action or install script. Version
`0.4.85` is downloaded only from
`https://github.com/superfly/flyctl/releases/download/v0.4.85/flyctl_0.4.85_Linux_x86_64.tar.gz`
and must match SHA-256
`c3b5ed05319adf8a265d68171758ea7b37bd340c5c3dc4e09e17fb6344b8ff90`
before it is extracted or added to `PATH`. GitHub reports the v0.4.85 release as
`immutable: false`, so the version tag and release URL are not trusted by
themselves. The repository validator rejects the setup action, resolver install
URLs, another platform or version, a changed digest, verification after
extraction, and every Fly-token job without this exact installer.

The image-gen HTTP service routes on `/healthz`, which proves that the process
can accept traffic. The scheduled GitHub monitor checks `/readyz` separately for
dependencies such as the image queue. Fly top-level readiness checks are not
used here because Fly halts a deploy when one fails. A dependency incident
therefore raises an alert without making Meta's webhook callback unreachable or
blocking a liveness-only recovery rollout.

The storage-proxy Fly app separately requires the runtime secret names
`STORAGE_RATE_LIMIT_REDIS_URL`, `STORAGE_RATE_LIMIT_KEY_SECRET`,
`R2_LIFECYCLE_ACCESS_KEY_ID`, and `R2_LIFECYCLE_SECRET_ACCESS_KEY`. The Redis
endpoint must be private and shared by every proxy Machine; the key secret must
contain at least 32 random bytes. The lifecycle pair must be a separate
Cloudflare R2 Admin Read only credential. That provider grant is account-wide
bucket listing/configuration, object read/list, and read-only R2 Data Catalog
table/metadata access, while the ordinary object credential stays bucket-scoped
Object Read & Write. The proxy consumes the lifecycle pair only once per process
startup for `GetBucketLifecycleConfiguration`, before it listens; request
handling and the proxy do not use Data Catalog. Never use Admin Read & Write or
put any credential value in repository or CI logs. The runtime can prove that the two
access-key IDs differ and that the lifecycle read succeeds, but the S3
credential contract cannot technically attest the Cloudflare permission level.
Verify that grant in the Cloudflare UI.

Startup and `/readyz` prove the shared limiter, while `/healthz` remains a
liveness-only signal. Deploy and rollback/recovery gates for an attested runtime
check `/readyz` separately. During the exact `legacy-bootstrap` /
`awaiting_attested_runtime` transition, the scheduled uptime gate checks only
`/healthz` because that legacy image has no public readiness route. The same
liveness-only check remains during `runtime_reviewed`, when the attested image
is approved but may not yet be live. After a successful deploy proves
`/readyz`, a follow-up reviewed manifest change records `runtime_deployed`; the
repository validator then requires `/readyz` with
`rateLimiter: "shared_redis"`. Storage operations fail closed when the limiter
cannot be reached.

## Required GitHub configuration

Protect `main` with a repository ruleset that requires a pull request and the
repository's exact CI checks. Keep force-pushes and deletion blocked. The
production workflows and validator paths must be covered by those checks; a
workflow change may not silently skip its own CI.

Create a protected environment named `production` with required reviewers,
administrator bypass disabled, and access restricted to protected `main`. Add
these environment secrets:

- `FLY_GATEWAY_DEPLOY_TOKEN`: limited to `leaderbot-openclaw-gateway`;
- `FLY_IMAGE_GEN_DEPLOY_TOKEN`: limited to `leaderbot-fb-image-gen`;
- `FLY_STORAGE_PROXY_DEPLOY_TOKEN`: limited to `leaderbot-storage-proxy`;
- `FLY_DATABASE_MIGRATION_TOKEN`: limited to snapshot, temporary restore-volume,
  restore-probe, reviewer-approved orphan cleanup, and the isolated database
  tunnel for `leaderbot-portal-mysql`; it has no SSH or Machine-exec authority;
- `FLY_DATABASE_AUDIT_TOKEN` (optional): temporary access dedicated to
  `leaderbot-portal-mysql`. The inventory diagnostic reads Machine and volume
  metadata. Both bounded Test-credit proofs also require a private proxy to
  port 3306 on the reviewed Machine. A passing inventory check proves only
  metadata access. The SQL inspection uses the existing provisioner credential.
  These three steps select the audit token when present and otherwise use
  `FLY_DATABASE_MIGRATION_TOKEN`. An access rejection ends that attempt.
  Remove the temporary secret and revoke its token after the approved use.
- `FLY_DATABASE_REPAIR_EXEC_TOKEN`: a short-lived Machine-exec token limited to
  `leaderbot-portal-mysql` and the two complete reviewed root-MySQL wrappers
  for prepare and revoke-super. It exists only for the reviewed schema
  transition and is revoked after the transition. SQL is one positional
  argument, never shell source. The database URL is not passed to `flyctl`;
- `FLY_DATABASE_CLEANUP_EXEC_TOKEN`: optional, separate four-hour exact-command
  token for the protected pre-DDL failure-cleanup workflow below. Never replace
  the failed run's repair secret with this credential;
- `IMAGE_GEN_DATABASE_MIGRATION_URL`: `127.0.0.1:13306` URL for the dedicated
  expand principal;
- `IMAGE_GEN_DATABASE_PROVISIONER_URL`: `127.0.0.1:13306` URL for the separate
  protected database provisioner that alone creates, grants, locks, unlocks,
  and drops reviewed MySQL principals;
- `META_APP_ID` and `META_APP_SECRET`: used only to read and verify webhook
  subscriptions; values are never printed.

### One-off repair-exec token installation and verified retirement

Use a reviewed checkout and the operator's local `flyctl auth login` and
`gh auth login` sessions, never workflow credentials. The retirement command
requires Fly CLI `0.4.94`, the version used by the root-command helper. Pause
other schema-transition dispatches and secret rotation for this operation;
Fly token revocation and GitHub secret deletion have no shared atomic lock.
Do not run these commands from Actions, shell tracing, or a recorded terminal.

Dispatch `image-gen-schema-transition.yml` on protected `main`, but **do not
approve its `production` job yet**. Record that exact run ID and attempt from
GitHub. Environment secrets are resolved when the protected job starts, so
install the token while the job waits for approval. Confirm that the named
repair-exec secret is absent first; never overwrite a previous transition's
unretired secret. A previous incomplete cleanup must be resolved before a new
transition proceeds.

```bash
set -euo pipefail
set +x
unset FLY_API_TOKEN GH_TOKEN GITHUB_TOKEN
run_id=REPLACE_WITH_EXACT_WAITING_RUN_ID
run_attempt=1
[[ "$run_id" =~ ^[1-9][0-9]*$ ]]
[[ "$run_attempt" =~ ^[1-9][0-9]*$ ]]
gh run view "$run_id" --repo Dj-Shortcut/openclaw-facebook \
  --json databaseId,attempt,event,headBranch,status,workflowName,url
test "$(gh secret list --repo Dj-Shortcut/openclaw-facebook --env production \
  --json name --jq '[.[] | select(.name == "FLY_DATABASE_REPAIR_EXEC_TOKEN")] | length')" = 0
prepare_command_csv="$(node --input-type=module -e \
  'import {PREPARE_ROOT_EXEC_COMMAND_FLYCTL_CSV} from "./scripts/provision-image-gen-credit-provisioner-exec.mjs"; process.stdout.write(PREPARE_ROOT_EXEC_COMMAND_FLYCTL_CSV)')"
cleanup_command_csv="$(node --input-type=module -e \
  'import {SUPER_CLEANUP_EXEC_COMMAND_FLYCTL_CSV} from "./scripts/image-gen-super-cleanup-exec.mjs"; process.stdout.write(SUPER_CLEANUP_EXEC_COMMAND_FLYCTL_CSV)')"
flyctl tokens list --app leaderbot-portal-mysql --scope app | \
  REPAIR_RUN_ID="$run_id" node --input-type=module -e \
  'import {parseFlyTokenInventory} from "./scripts/retire-image-gen-repair-exec-token.mjs"; let s=""; for await (const c of process.stdin) s+=c; if (parseFlyTokenInventory(s).some(t=>t.name===`leaderbot-pr486-repair-${process.env.REPAIR_RUN_ID}`)) process.exit(1)'
repair_token_json="$(flyctl tokens create machine-exec \
  --app leaderbot-portal-mysql --name "leaderbot-pr486-repair-$run_id" \
  --expiry 4h --command-prefix "$prepare_command_csv" --command-prefix "$cleanup_command_csv" --json)"
repair_token="$(printf '%s' "$repair_token_json" | node --input-type=module -e \
  'try { let s=""; for await (const c of process.stdin) s+=c; const v=JSON.parse(s).token; if(typeof v!=="string" || !v.trim()) process.exit(1); process.stdout.write(v); } catch { process.exit(1); }')"
unset repair_token_json prepare_command_csv cleanup_command_csv
token_id="$(flyctl tokens list --app leaderbot-portal-mysql --scope app | \
  REPAIR_RUN_ID="$run_id" node --input-type=module -e \
  'import {parseFlyTokenInventory} from "./scripts/retire-image-gen-repair-exec-token.mjs"; let s=""; for await (const c of process.stdin) s+=c; const t=parseFlyTokenInventory(s).filter(t=>t.name===`leaderbot-pr486-repair-${process.env.REPAIR_RUN_ID}`); if(t.length!==1 || t[0].revokedAt!==null) process.exit(1); process.stdout.write(t[0].id)')"
test -n "$token_id"
printf '%s' "$repair_token" | gh secret set FLY_DATABASE_REPAIR_EXEC_TOKEN \
  --repo Dj-Shortcut/openclaw-facebook --env production
unset repair_token
secret_updated_at="$(gh secret list --repo Dj-Shortcut/openclaw-facebook \
  --env production --json name,updatedAt \
  --jq '.[] | select(.name == "FLY_DATABASE_REPAIR_EXEC_TOKEN") | .updatedAt')"
test -n "$token_id"
test -n "$secret_updated_at"
```

Record only `run_id`, `run_attempt`, `token_id`, and `secret_updated_at` in the
operator evidence. Never record the token value. Fly CLI `0.4.94` parses
`--command-prefix` as RFC 4180 CSV fields. Both imported encodings decode to
complete reviewed wrappers, including their full shell source and fixed `$0`.
Both wrappers enforce exactly one SQL argument. The isolated MySQL 8.4.11 proof
accepted both prefixes with one short-lived token, rejected changed shell
source and missing/extra arguments, and exercised actual grants, replay and
verification-triggered rollback. Do not shorten either prefix, omit either
wrapper, use a deploy/migration token, or extend the four-hour expiry.
The two-prefix token uses the existing secret and retirement path; no additional
production secret is introduced. Fly's token inventory exposes
ID/name/expiry/revocation metadata, not command caveats; the exact creation
command above establishes the command restriction.
Only after successful installation and metadata capture may the operator
approve the protected job. If installation fails or the token expires, do not
approve the job or treat expiry as proof that temporary MySQL grants vanished.

After the exact run attempt is terminal and its **Revoke temporary migration
SUPER privilege** step succeeded, run:

```bash
node scripts/retire-image-gen-repair-exec-token.mjs \
  --run-id "$run_id" --run-attempt "$run_attempt" --token-id "$token_id" \
  --secret-updated-at "$secret_updated_at"
```

Success is only `repair_exec_token_retired` (exit zero). The command verifies
the exact latest main/dispatch attempt, current protected environment, executed
workflow matching this reviewed checkout, and the cleanup step's fixed-output
success gate. It resolves the one-off token by both exact ID and exact name,
revokes only that token, and requires an authoritative nonempty `Revoked At`
readback before deleting only `production/FLY_DATABASE_REPAIR_EXEC_TOKEN`.
It then verifies the secret is absent. It never reads the secret value or adds
revocation authority to workflow credentials.

#### Cleanup after a failed pre-DDL repair

Do not rerun a transition whose repair and SUPER cleanup both failed. The
separate `cleanup-image-gen-migration-super.yml` workflow accepts only the
latest exact failed transition attempt whose snapshot/tunnel setup succeeded
and whose DDL steps were all skipped. It uses the same protected `production`
environment and deployment concurrency, verifies the exact database Machine
and encrypted volume, invokes only `revoke-super`, and records the unchanged
`0016_expand` history. It never grants migration rights or applies DDL.

Preserve the original repair metadata, even if the token expired. Run these
cleanup-specific blocks from the reviewed, green `main` checkout with installed
verification dependencies, authenticated GitHub CLI, and pinned Fly CLI
`0.4.94`. Replace the six placeholders with the failed run's recorded metadata;
do not copy the normal repair-token creation block above. The existing repair
secret must remain present with its original timestamp.

```bash
set -euo pipefail
set +x
unset FLY_API_TOKEN GH_TOKEN GITHUB_TOKEN
failed_run_id=REPLACE_WITH_FAILED_RUN_ID
failed_run_attempt=REPLACE_WITH_FAILED_RUN_ATTEMPT
failed_head_sha=REPLACE_WITH_FAILED_SOURCE_SHA
database_machine_id=REPLACE_WITH_RECORDED_DATABASE_MACHINE_ID
repair_token_id=REPLACE_WITH_RECORDED_REPAIR_TOKEN_ID
repair_secret_updated_at=REPLACE_WITH_RECORDED_REPAIR_SECRET_UPDATED_AT
[[ "$failed_run_id" =~ ^[1-9][0-9]*$ ]]
[[ "$failed_run_attempt" =~ ^[1-9][0-9]*$ ]]
[[ "$failed_head_sha" =~ ^[a-f0-9]{40}$ ]]
[[ "$database_machine_id" =~ ^[a-f0-9]{14}$ ]]
test -n "$repair_token_id"
test -n "$repair_secret_updated_at"
cleanup_head_sha="$(gh api repos/Dj-Shortcut/openclaw-facebook/commits/main --jq .sha)"
test "$(git rev-parse HEAD)" = "$cleanup_head_sha"
test -z "$(git status --porcelain)"
GITHUB_REPOSITORY=Dj-Shortcut/openclaw-facebook \
GITHUB_API_URL=https://api.github.com \
GITHUB_TOKEN="$(gh auth token)" node scripts/validate-production-deployment.mjs \
  --verify-source-ci "$cleanup_head_sha"
test "$(gh api "repos/Dj-Shortcut/openclaw-facebook/actions/runs/$failed_run_id/attempts/$failed_run_attempt" \
  --jq '[.head_sha,.status,.conclusion,.event,.head_branch] | join(" ")')" = \
  "$failed_head_sha completed failure workflow_dispatch main"
test "$(gh secret list --repo Dj-Shortcut/openclaw-facebook --env production \
  --json name,updatedAt --jq '.[] | select(.name == "FLY_DATABASE_REPAIR_EXEC_TOKEN") | .updatedAt')" = \
  "$repair_secret_updated_at"
test "$(gh secret list --repo Dj-Shortcut/openclaw-facebook --env production \
  --json name --jq '[.[] | select(.name == "FLY_DATABASE_CLEANUP_EXEC_TOKEN")] | length')" = 0
fly_version="$(flyctl version)"
[[ "$fly_version" =~ ^flyctl\ v0\.4\.94([[:space:]]|$) ]]
flyctl tokens list --app leaderbot-portal-mysql --scope app | \
  CLEANUP_FAILED_RUN_ID="$failed_run_id" node --input-type=module -e \
  'import {parseFlyTokenInventory} from "./scripts/retire-image-gen-repair-exec-token.mjs"; let s=""; for await (const c of process.stdin) s+=c; if (parseFlyTokenInventory(s).some(t=>t.name===`leaderbot-pr486-cleanup-${process.env.CLEANUP_FAILED_RUN_ID}` && t.revokedAt===null)) process.exit(1)'
root_mysql_command_csv="$(node --input-type=module -e \
  'import {SUPER_CLEANUP_EXEC_COMMAND_FLYCTL_CSV} from "./scripts/image-gen-super-cleanup-exec.mjs"; process.stdout.write(SUPER_CLEANUP_EXEC_COMMAND_FLYCTL_CSV)')"
cleanup_token_json="$(flyctl tokens create machine-exec \
  --app leaderbot-portal-mysql --name "leaderbot-pr486-cleanup-$failed_run_id" \
  --expiry 4h --command-prefix "$root_mysql_command_csv" --json)"
cleanup_token="$(printf '%s' "$cleanup_token_json" | node --input-type=module -e \
  'try { let s=""; for await (const c of process.stdin) s+=c; const v=JSON.parse(s).token; if(typeof v!=="string" || !v.trim()) process.exit(1); process.stdout.write(v); } catch { process.exit(1); }')"
unset cleanup_token_json root_mysql_command_csv
cleanup_token_id="$(flyctl tokens list --app leaderbot-portal-mysql --scope app | \
  CLEANUP_FAILED_RUN_ID="$failed_run_id" node --input-type=module -e \
  'import {parseFlyTokenInventory} from "./scripts/retire-image-gen-repair-exec-token.mjs"; let s=""; for await (const c of process.stdin) s+=c; const t=parseFlyTokenInventory(s).filter(t=>t.name===`leaderbot-pr486-cleanup-${process.env.CLEANUP_FAILED_RUN_ID}` && t.revokedAt===null); if(t.length!==1 || t[0].revokedAt!==null) process.exit(1); process.stdout.write(t[0].id)')"
test -n "$cleanup_token_id"
test "$cleanup_token_id" != "$repair_token_id"
test "$(gh secret list --repo Dj-Shortcut/openclaw-facebook --env production \
  --json name --jq '[.[] | select(.name == "FLY_DATABASE_CLEANUP_EXEC_TOKEN")] | length')" = 0
printf '%s' "$cleanup_token" | gh secret set FLY_DATABASE_CLEANUP_EXEC_TOKEN \
  --repo Dj-Shortcut/openclaw-facebook --env production
unset cleanup_token
cleanup_secret_updated_at="$(gh secret list --repo Dj-Shortcut/openclaw-facebook \
  --env production --json name,updatedAt \
  --jq '.[] | select(.name == "FLY_DATABASE_CLEANUP_EXEC_TOKEN") | .updatedAt')"
test -n "$cleanup_token_id"
test -n "$cleanup_secret_updated_at"
test "$cleanup_token_id" != "$repair_token_id"
```

Record only the eight metadata values, never either credential. If creation,
installation, or metadata capture is uncertain, stop and inspect that exact
cleanup identity; do not rerun token creation or replace the repair secret.
For an explicitly authorized replacement after a terminal failed cleanup, use
the retirement CLI with `--failed-cleanup-credential-only` followed by its
existing nine metadata argument pairs. This mode requires the latest cleanup
run to have failed and preserves the original repair secret unchanged. Before
any mutation it fetches the exact attempt job log from GitHub and compares all
eight runner-rendered request metadata fields in the successful source-check
step with the requested identities. Missing, masked, ambiguous, or mismatched
metadata fails closed; a later replacement cannot borrow the older failed run.
Raw logs and credential identifiers must not be copied into repository evidence.
It
retires only the recorded cleanup token and secret, and never supplies database
cleanup evidence. Successful database cleanup is still required by the normal
retirement path. Retired same-name historical tokens may remain visible; active
same-name collisions still block replacement, and identity is always bound to
the recorded token ID and secret timestamp rather than its name alone.
The cleanup also refuses to report success if any non-system MySQL account
still has `SUPER`, including a former migration account after credential
rotation. It does not revoke privileges from other accounts automatically.

The revoke-only runner sends one bounded Machines Exec API request to the
exact verified database Machine. It uses `SUPER_CLEANUP_EXEC_COMMAND` and passes
the bounded SQL batch as one positional argument to `mysql --execute`, using
the API's `command` array rather than its shell-parsed `cmd` string. The token's
CSV encoding is only for the Fly CLI credential-creation flag, not the API body.
The fixed shell source never evaluates SQL as shell code and rejects additional
arguments. Both repair operations use `--command-prefix` for their complete fixed wrappers:
Fly compares parsed argument lists, including the complete `-lc` script and
its fixed `$0`. The sole trailing argument is the SQL batch. An exact
`--command` for the wrapper would reject every batch; a shorter prefix (such
as `/bin/sh`) would allow arbitrary shell source and is forbidden. The prepare
credential above carries exactly the two reviewed wrappers; this is not a
blanket permission to broaden other credentials. The cleanup token still permits root SQL, just
as the former stdin transport did, so keep its four-hour expiry, protected-job
approval, exact app binding, and verified retirement. Before using this revised
credential on production, prove on an isolated target that the intended command
succeeds while changed shell source and extra arguments fail. An operator-token
probe alone does not satisfy this requirement.
Read-only production probes returned empty stdout for both API stdin
forms, while the explicit SQL argument returned its expected marker. Do not
reuse a token restricted to the former stdin command: preserve its metadata and
revoke it with verified readback before installing the separately recorded
replacement cleanup credential. Keep the original repair secret unchanged.
There is no SSH fallback, redirect, or automatic request
retry. One root session holds the existing repair lock while the separate
migration connection verifies the exact account, grants, and schema history
before and after the revoke. Each approval must belong to that live verifier
connection; disconnecting or releasing a wait lock is not approval. Success
requires both local verifications, the request-specific output marker, a remote
zero exit code, and empty stderr. The Exec/verification protocol has a 45-second
local deadline and a 40-second remote execution bound; that deadline does not
include the runner's preceding database connection and initial inspection.

A timeout or lost response after approval can still mean that `SUPER` was
revoked. It never means rollback or successful cleanup: preserve the exact
credential metadata and investigate before another protected attempt. Local
MySQL tests do not prove that Fly accepts the command-scoped token; only the
protected run and its artifact establish production completion. This transport
applies to `revoke-super` and the migration-principal `prepare` command.
Prepare uses one root batch and a separate live controller: the root holds the
repair lock, the controller approves only missing rights, and failed
verification compensates only that batch's delta. The root batch never retries
or reconnects. A transport/SQL failure with an uncertain result is explicitly
cleanup-incomplete, never success or proof of rollback. Bootstrap of a new
definer-provisioner account remains a separate operator-only SSH path; it is
not used by this schema-transition repair.

Prepare's shared time budgets allow three eight-second controller waits and
four five-second SQL lock waits, plus at least ten seconds for execution and
response: the remote request is bounded to 55 seconds and the local protocol
to 65 seconds. A server crash or SQL error after a GRANT can nevertheless leave
rights applied before compensation runs. On cleanup-incomplete, retain the
exact operation/credential metadata, inspect the effective rights, and use the
reviewed recovery path; never retry a grant blindly or infer rollback from an
absent response. The protected transition's unconditional SUPER-cleanup step
still runs on failures.

Dispatch once using GitHub CLI `2.95.0` or a version that returns the created
run URL. Capture that exact URL, not the most recent run in a list. If dispatch
returns no unambiguous URL, inspect Actions without dispatching again. Keep the
same shell metadata for the retirement command below.

```bash
cleanup_dispatch_output="$(gh workflow run cleanup-image-gen-migration-super.yml \
  --repo Dj-Shortcut/openclaw-facebook --ref main \
  -f failed_run_id="$failed_run_id" -f failed_run_attempt="$failed_run_attempt" \
  -f failed_head_sha="$failed_head_sha" -f database_machine_id="$database_machine_id" \
  -f repair_token_id="$repair_token_id" -f repair_secret_updated_at="$repair_secret_updated_at" \
  -f cleanup_token_id="$cleanup_token_id" -f cleanup_secret_updated_at="$cleanup_secret_updated_at")"
cleanup_run_id="$(printf '%s' "$cleanup_dispatch_output" | node --input-type=module -e \
  'let s=""; for await (const c of process.stdin) s+=c; const ids=[...new Set([...s.matchAll(/https:\/\/github\.com\/Dj-Shortcut\/openclaw-facebook\/actions\/runs\/([1-9][0-9]*)(?![0-9])/g)].map(m=>m[1]))]; if(ids.length!==1) process.exit(1); process.stdout.write(ids[0]);')"
unset cleanup_dispatch_output
cleanup_run_attempt="$(gh api "repos/Dj-Shortcut/openclaw-facebook/actions/runs/$cleanup_run_id" --jq .run_attempt)"
test "$cleanup_run_attempt" = 1
test "$(gh api "repos/Dj-Shortcut/openclaw-facebook/actions/runs/$cleanup_run_id" \
  --jq '[.head_sha,.event,.head_branch,.path] | join(" ")')" = \
  "$cleanup_head_sha workflow_dispatch main .github/workflows/cleanup-image-gen-migration-super.yml"
gh run view "$cleanup_run_id" --repo Dj-Shortcut/openclaw-facebook \
  --json databaseId,attempt,headSha,status,workflowName,url
```

Approve only this recorded run's protected production job after checking the
eight inputs. The workflow independently verifies the full predecessor chain
before database access. Record `cleanup_run_id` and `cleanup_run_attempt` too.

After the cleanup workflow succeeds, retire both credentials:

```bash
node scripts/retire-image-gen-repair-exec-token.mjs \
  --run-id "$failed_run_id" --run-attempt "$failed_run_attempt" --token-id "$repair_token_id" \
  --secret-updated-at "$repair_secret_updated_at" \
  --cleanup-run-id "$cleanup_run_id" --cleanup-run-attempt "$cleanup_run_attempt" \
  --cleanup-token-id "$cleanup_token_id" \
  --cleanup-secret-updated-at "$cleanup_secret_updated_at" \
  --database-machine-id "$database_machine_id"
```

Only `repair_and_cleanup_exec_tokens_retired` means completion. This path
revalidates both runs, reviewed workflow bytes, the immutable cleanup artifact,
and both unchanged secret timestamps before mutation. It reads every page of
Fly's app-scoped metadata inventory without requesting token values. An active
token still requires explicit revoked-at readback. Only after the recorded
four-hour maximum window may a token absent from that complete inventory be
treated as already absent; that is not claimed as an explicit revocation or as
proof of database cleanup. The separate successful protected cleanup proof is
always required. Original normal-transition retirement behavior is unchanged.

On `repair_exec_token_retirement_failed` (exit one), retain these same four
metadata values and retry only after the evidence or external operation is
resolved. Repeating the command handles an already revoked token, an already
absent secret, and uncertain mutation responses. A replacement secret's changed
`updatedAt` is rejected even on a later retry. Failed/skipped/missing SUPER
cleanup, a newer run/attempt, missing inventory, or unknown grant state blocks
retirement; there is no `--no-grant` bypass. Preserve cleanup access and obtain
a fresh reviewed SUPER-revocation proof before retiring credentials in those
cases. Do not infer database cleanup from token expiry or cancellation alone.

Create a second environment named `production-inspection`, limited to protected
`main`, with no reviewer or wait timer and with administrator bypass disabled.
Its default inspection credential is `FLY_PRODUCTION_READONLY_TOKEN`, an
expiring Fly organization read-only token. For an image-gen release, set
`image_gen_only_inspection=true` to require `FLY_IMAGE_GEN_READONLY_TOKEN`
from this environment. Provision that optional credential as a read-only
derivative of a token restricted to `leaderbot-fb-image-gen`.

For an explicitly authorized test of a directly issued temporary organization
read-only credential, store it separately as `FLY_TEMP_ORG_READONLY_TOKEN`
in `production-inspection` and select `temporary_org_inspection=true` with
`target=image-gen`. This credential has organization read scope. The preflight
reads metadata only for `leaderbot-fb-image-gen`. The two optional modes are
mutually exclusive. An absent selected secret stops the check. For inspection
alone, cancel the run after the metadata check succeeds and before approving
the separate `production` job.

The chosen
credential must exist for preflight to proceed. The early safety gate may
use it only for metadata-only config,
release, image, Machine, and scale reads. It must never use logs, SSH, volumes,
secrets, or customer-content paths. This gate runs before a queued production
approval can block an older recovery.

Create a third environment named `production-recovery`, also limited to
protected `main`, with no reviewer or wait timer and with administrator bypass
disabled. Recovery must be able to start automatically after a failed or
cancelled deployment; adding a human approval here can leave a failed release
live and let a waiting deployment block its repair. Add separate app-scoped
`FLY_GATEWAY_RECOVERY_TOKEN`, `FLY_IMAGE_GEN_RECOVERY_TOKEN`,
and `FLY_STORAGE_PROXY_RECOVERY_TOKEN` secrets.
Add `FLY_RECOVERY_READONLY_TOKEN` as a separate expiring Fly
organization-readonly token. Successor checks may use it only for metadata-only
config, release, image, Machine, and scale reads; it receives no deployment,
database, log, SSH, volume, secret, or customer-content access.
`production-recovery` contains only these three app rollback tokens and this one
metadata token. Never add a database-app write token, database URL, SQL
credential, or `FLY_DATABASE_MIGRATION_TOKEN` to this reviewerless environment.
Automatic app recovery receives no SQL credential or database URL. Image-gen
rollback compatibility is proven from the immutable
`rollback-schema-phase.txt` artifact, the exact interrupted manifest-bound
schema phase, and that manifest's reviewed rollback-image compatibility map.
Those checks expose metadata only and cannot inspect customer tables, views,
triggers, messages, or other tenant content.

Create a fourth environment named `production-schema-cleanup`, limited to
protected `main`, with no reviewer or wait timer and with administrator bypass
disabled. It contains only `FLY_DATABASE_MIGRATION_TOKEN`, scoped to the exact
restore-probe Machine and volume cleanup operations for
`leaderbot-portal-mysql`. The manual janitor may enter this environment only in
its mutation job after its separate reviewer-gated `production` approval job
has succeeded. Never put this database write token in `production-recovery`.

Every durable rollback plan contains `recovery-protocol.txt` with exact value
`v1`. Recovery first copies and hashes the dependency-free controller from the
current protected workflow commit, then checks out the interrupted commit only as manifest/configuration data. It never executes the interrupted commit's
validator. Protocol v1 must remain supported for at least the full 30-day
rollback-artifact retention window; an absent or unknown protocol blocks before
any production Fly credential or mutation is exposed. Recovery scale counts are
derived only from the exact v1-validated interrupted manifest, never from hardcoded counts in the current workflow.

The orphan schema-probe janitor is `workflow_dispatch` only. It rejects every
non-main ref and completes a reviewer-gated `production` approval job before
its separate mutation job enters the shared image-gen lock. The mutation job is
bound to the protected-main, reviewerless `production-schema-cleanup`
environment only after that approval dependency completes, and only then can
expose its narrowly scoped database migration token and enter the shared lock.
This avoids both an unapproved lock holder and a second approval wait while the
lock needed by automatic recovery is held. It has no `workflow_run`, schedule,
or reviewerless trigger path that can skip the approval job. The protected
schema-transition job still runs its own bounded `if: always()` cleanup inside
the already approved production job; use the manual janitor only when runner
loss leaves an identified orphan.

Keep deploy, database, and recovery Fly tokens separate. An app token must not
be able to change another app or the database recovery volume. Rotate a token
by creating the replacement at the provider, updating only its environment
secret, completing a no-mutation validation, and then revoking the old token.
Never print a token during creation or verification.

Before every production release, verify through the GitHub environment API or
Settings UI that `production` still requires its reviewer and has no
administrator bypass, while
`production-inspection` and `production-recovery` have protected-main access,
no reviewer, no wait timer, and no administrator bypass. Also verify that the
inspection environment contains only its read-only Fly token. Verify that
`production-schema-cleanup` also has protected-main access, no reviewer, no wait
timer, no administrator bypass, and only its narrowly scoped database migration
token. Treat any drift as a release blocker.

During the reviewed `0016_expand -> 0018_credit_checkout_reservation`
transition, keep four execution roles separate from a fifth protected
provisioner. Except for the conditional `SUPER` case below, the first four may
not have a global privilege or `WITH GRANT OPTION`:

- temporary pre-migration 0016 runtime: schema-level exactly `SELECT, INSERT,
UPDATE, DELETE`;
- 0017/0018 credit migration and credit-object definer: schema-level exactly
  `CREATE, CREATE TEMPORARY TABLES, ALTER, INDEX, REFERENCES, SELECT, INSERT,
UPDATE, TRIGGER, CREATE ROUTINE, ALTER ROUTINE`, table-level exactly `DELETE`
  on `billing_intents`, and table-level exactly `CREATE, DELETE` on
  `credit_wallets`; the table-level `CREATE` permits MySQL to record the exact
  future-table grant before 0017 creates that table and does not permit schema
  DELETE;
- final 0018 credit runtime: schema-level `SELECT`, table-level `INSERT, UPDATE,
DELETE` only on the 41 entries in `productionRuntimeWritableTableNames`, and
  `EXECUTE` only on the 17 entries in `creditWalletRoutineNames`; it has no
  direct DML on `credit_wallets`, `credit_reservations`, or `credit_ledger`;
- persistent trigger definer: table-level `SELECT, TRIGGER` on `billing_outbox`
  and table-level `SELECT, UPDATE, TRIGGER` on
  `billing_scheduler_tenants`, with no rights on any other table; this role
  remains limited to the legacy billing triggers during the transition.
- protected provisioner: account-administration and grant authority used only
  inside reviewer-gated `production` jobs; it is never available to the app,
  production inspection, automatic recovery, or no-review cleanup. Its exact
  grants are global `CREATE USER` without grant option, table-level `SELECT` on
  `mysql.user` without grant option, schema-level `SELECT, EXECUTE WITH GRANT
OPTION`, table-level `INSERT, UPDATE, DELETE WITH GRANT OPTION` only on the 41
  entries in `productionRuntimeWritableTableNames`, and table-level `CREATE,
DELETE WITH GRANT OPTION` only on `credit_wallets`. It has no other grant, is
  not root, and has no `ALL`, `SUPER`, or schema-wide DML or DDL grant. The
  schema-wide `EXECUTE` delegation is required because this credential exists
  before the 17 reviewed credit procedures do; the staging workflow still
  grants the runtime only their exact names.

MySQL may additionally expose creator grants of `ALTER ROUTINE` and `EXECUTE`
to the credit migration principal only for those 17 procedures and the
transitional `credit_create_wallet` until 0018 drops it. Global `SUPER` is
required and accepted only when binary logging is enabled and
`log_bin_trust_function_creators` is disabled; otherwise it is excessive.
After creating or rotating a runtime or migration principal, run its exact
phase-matched protected inspection; missing or excessive grants fail closed.
The credit migration additionally requires
`@@GLOBAL.automatic_sp_privileges=1`. Every already-created credit procedure
must name the authenticated migration account from `CURRENT_USER()` as its
definer and retain an exact procedure-level creator `EXECUTE` grant before the
transition may resume. Schema-level `ALTER ROUTINE` remains part of the exact
migration-principal contract; MySQL need not duplicate it per procedure.
Before that first inspection, the protected transition creates a fresh
encrypted volume snapshot and uploads its metadata before any repair. This is
a recovery reference, not restore proof; the later independently restored and
verified snapshot remains the DDL rollback gate. It then runs the fixed-output
migration-role repair. That repair accepts only an otherwise exact migration
role missing a subset of `CREATE`, `TRIGGER`, `CREATE ROUTINE`, and `ALTER
ROUTINE`, plus conditional global `SUPER` only when the inspected binary-log
settings require it. It uses the root credential only inside the exact reviewed
database Machine, never exports the credential or account identity, grants the
schema subset first, and grants `SUPER` last. It immediately runs the strict
`credit-expand` inspection. A failed verification re-reads the effective grants
even when transport failed after MySQL may have committed, reconnects under a
fresh repair lock when the root transport was lost, revokes `SUPER` before any
schema rights proven to have been added by that attempt, and verifies the
rollback; an incomplete rollback stops with a distinct fixed marker. The
mutation decision is made only after the repair lock is held. An
already-correct role is a no-op. A resumed exact 0017 or 0018 history must
already have every required schema, table, and routine privilege. It may add
only conditional `SUPER` for the immutable bridge inspection; it never repairs
missing schema privileges after DDL. Before taking the usable 0016 recovery
snapshot, the workflow revokes temporary `SUPER` and verifies its absence.
Only after restoring that snapshot, uploading its evidence, and rechecking the
settled bridge may it prepare the conditional privilege again for DDL. The
recovery artifact records `snapshot.temporarySuperAbsent: true`; old artifacts
without that evidence cannot be used for resume or promoted from the untested
pre-repair reference. After either a successful or failed DDL attempt, an `always` cleanup
reopens only the same reviewed root command, revokes `SUPER`, and verifies that
it is absent before success evidence is recorded or the isolated tunnel is
stopped. Cleanup failure is terminal and preserves the fixed stdout
cleanup-incomplete marker. The repair helper additionally emits the metadata-only
stderr event `credit_migration_principal_operation_failed` with an allowlisted
operation and last-entered stage. This is a diagnostic location, not proof of
the root cause, absence of mutation, or successful rollback. Error details,
identifiers, grants, and credentials are never included. The normal
schema transition remains reviewer-gated and no credit DDL runs before this
repair and inspection succeed.

The protected workflow then performs the non-mutating migration-principal and
schema-phase inspection, creates, restores, validates, and durably uploads the
exact pre-credit recovery evidence. This pregrant inspection accepts an
absent or incomplete subset of only the two reviewed definer table grants so a
connection loss between their two statements remains resumable; it rejects any
revoke or unreviewed privilege. Only after the recovery evidence exists does it
open the separate provisioner connection, prove every effective provisioner
grant matches the exact ceiling above, discover the migration account through
`CURRENT_USER()`, and idempotently complete the two exact definer table grants.
A second strict migration-principal inspection runs before credit DDL.
The workflow never passes the provisioner connection to the migrator or
application and does not log either database account identity. The
runtime-principal staging and cleanup workflows use this same separately
protected provisioner secret; they never reuse the migration principal for
account administration.
If the credit transition is abandoned or rolled back without retaining the
credit routines, use a separate reviewed cleanup to revoke `DELETE` on
`billing_intents` and `CREATE, DELETE` on `credit_wallets` from the migration
account. Do not widen that cleanup to schema-level DELETE.
Inspect the separate legacy trigger-definer grants privately and require the
automatic runtime trigger probe below. Bootstrap/contract DDL credentials stay
outside these workflows. No MySQL principal is provisioned to automatic no-review
application recovery.

The trigger definer is a non-runtime executor for the three contract-pinned
billing triggers. Its complete privilege set is table-level `SELECT, TRIGGER`
on `billing_outbox` plus table-level `SELECT, UPDATE, TRIGGER` on
`billing_scheduler_tenants`. It has no rights on any other table and does not
have `INSERT`, `DELETE`, DDL, a schema/global privilege or grant option. Never
add `TRIGGER` to either application runtime. Keep the separate legacy
billing-trigger definer and credit migration/credit-object definer on their
exact contract-pinned grants; change either definer only through a reviewed
migration and reprobe.

Before an image-gen rollout, the protected deployment extracts the reviewed
probe from the candidate image, uploads it to one exact started app Machine,
and runs it with that Machine's DML-only runtime identity. The probe locks one
test-mode outbox scheduler row, performs a no-change scheduler update, inserts
and updates one synthetic outbox row with explicit ID `0` under the
connection-local `NO_AUTO_VALUE_ON_ZERO` SQL mode, then rolls the transaction
back and proves the synthetic row is absent. This defined MySQL mode stores
zero instead of allocating a sequence value. The disposable-MySQL regression
also proves the persistent InnoDB auto-increment counter is identical before
and after. This activates all three billing triggers without a Mollie call,
durable row or sequence mutation. The uploaded probe is removed before the
rollout. Any trigger-definer privilege failure therefore blocks before a
Machine is replaced.

If this probe reports `scheduler_update_trigger`, `outbox_insert_trigger` or
`outbox_update_trigger`, stop the release. Never repair it by adding `TRIGGER`
to the runtime account. Before changing a definer, a reviewer-approved database
administrator must privately confirm a recoverable encrypted database snapshot
has status `created`, commercial billing remains disabled, the schema contains
exactly the three contract trigger names, and their metadata plus bodies match
`0015_production_readiness_registry.sql`.

When those triggers currently name the runtime account as their definer, the
administrator must create one separate non-runtime account, lock it against
login, and grant it only table-level `SELECT, TRIGGER` on `billing_outbox` and
table-level `SELECT, UPDATE, TRIGGER` on `billing_scheduler_tenants`, without
rights on any other table, schema/global privileges or grant option. Using a
separately authenticated administrator with the required definer authority,
recreate all three exact checked-in triggers with that account as their
explicit definer in one reviewed maintenance transition. Keep the
pre-migration runtime at its exact legacy grants only until the final 0018
runtime principal is staged and proven; do not reuse the credit migration
principal as an application runtime or as the separate legacy billing-trigger
definer. MySQL account locking blocks login but does not disable execution of
stored objects that name the locked account as definer.

After the transition, privately prove that all three triggers name exactly that
one locked account and that its only effective object grants are the two exact
table-level sets above. Do not print the account name, grant output or
connection URL. Run the phase-matched runtime (`runtime` or `credit-runtime`)
and migration (`credit-expand`) schema inspections plus the runtime trigger
probe before another deploy, and retain the evidence as metadata only.
That schema inspection deliberately omits privileged trigger metadata, while
bootstrap inspection requires each trigger definer to equal the connected
bootstrap principal. It therefore cannot certify this locked, separate
definer. For this transition, the required replacement gate is the private
three-trigger metadata/body tuple plus exact two-table grant check above,
followed by the DML runtime probe. Do not claim that a bootstrap inspection
under the administrator or expand account verified this boundary. Any body,
SQL-mode, definer, grant or probe mismatch is a failed transition and must be
restored from the reviewed trigger definitions or the pre-change snapshot
before billing is enabled.

The gateway currently has `deploymentEnabled: false`. This is an explicit
bootstrap gate, not an operator override: both the workflow and the canonical
package script reject it. Rehearse the volume migration and prove the current
managed release first. Adding a digest and changing the flag is deliberately
not enough to enable it. `apps.gateway.stateRebaseline` now records the exact
legacy Machine, image, encrypted volume, mount and region as metadata-only
evidence. The legacy release has no deployment label, so the manifest uses the
explicit `legacy_unlabeled` sentinel rather than inventing an identity. Its
three configuration hashes remain `null` together until a canonical capture is
reviewed; that unresolved state cannot advance. A later, separately reviewed
transition must fill all three hashes, bind an attested artifact built from
fully pinned inputs, pass the protected volume-copy rehearsal, and independently
review both recovery and successor identities. Until that complete transition
settles, the workflow rejects the target before production approval or any Fly
mutation and gateway quota enforcement stays off.

## Normal release

1. Merge a reviewed PR into `main` only after CI passes.
2. For image-gen or storage-proxy, dispatch `Build trusted production artifact`
   for the exact target. The workflow builds from that reviewed `main` commit,
   checks it, pushes an immutable digest, and records a GitHub attestation.
3. Put that exact digest, its source commit, and its artifact kind in
   `deploy/production/apps.json` through a second reviewed PR. The validator
   rejects an untrusted digest or an unsafe transition state.
4. Dispatch `Deploy production`, choose exactly one target, and supply the exact
   reviewed digest when the workflow requests `rollback_image`.
5. Approve the protected `production` environment. A green build does not
   override `deploymentEnabled: false`; a blocked target stays blocked.
6. Retain the uploaded release artifacts. They contain metadata for the release
   before and after deployment, an immutable `rollback-image.txt`, and the exact
   checked-in reviewed rollback config copied to `before.fly.toml`. Image-gen's
   plan also contains `rollback-schema-phase.txt`, captured from the exact
   reviewed manifest only after the rollback image is proven compatible with
   that phase. These artifacts contain no tenant content or secrets. A live Fly
   config is evidence only and is never trusted as rollback input.
   Image-gen captures the deployment identity from strict settled-live
   Machine/release evidence, then selects the exact identity/image-bound
   checked-in restore config. A second settled-live check must return the same
   tuple, including the release watermark, after the config is copied. The
   app-level `fly config show` identity may describe a failed later release or
   be absent; it must not select the rollback file. Post-rollback verification
   remains strict and is not replaced by this pre-deployment capture rule.
7. Complete the relevant live Messenger smoke test. For image generation, check
   both prompt-first generation and a source-photo edit while confirming quota
   enforcement remains active.

Image-gen keeps `/healthz` as its liveness diagnostic and also configures
`/readyz` as a Fly service check for traffic readiness. Operational billing
therefore needs its initial scheduler heartbeats within the 45-second readiness
grace; a missing database, schema, lane or heartbeat keeps the Machine out of
service. The external uptime workflow checks both endpoints independently.

### Storage-proxy immutable release

The storage proxy is an independent production app. Never build or deploy it
locally.

1. Dispatch `Build trusted production artifact` with `storage-proxy` from a
   reviewed `main` commit.
2. Review the attested digest and record it in the manifest with transition
   state `runtime_reviewed`. For the first trusted rollout, retain only the exact
   proven legacy image as rollback.
3. Merge that manifest PR through green CI, then dispatch `Deploy production`
   with `storage-proxy` and the exact reviewed digest.
4. The workflow verifies the artifact's source and attestation, captures the
   previous image and Fly config, checks live drift, deploys the digest, and
   tests `/healthz` and `/readyz`. On failure it restores and verifies the
   captured release.
5. Only after that successful deploy, record transition state
   `runtime_deployed` in a reviewed follow-up PR. The scheduled monitor then
   requires public `/readyz` and the shared Redis limiter. Keep the exact legacy
   rollback until a later attested runtime can replace it.

While the transition is `runtime_reviewed`, `reviewedImage` is the new attested
deployment candidate; it is not yet evidence of the live image. The exact
`artifactTransition.legacyImage` remains the live baseline and sole reviewed
rollback until the runtime deploy succeeds. Record only an immutable digest in
`reviewedImage`, then move to `runtime_deployed` in the reviewed follow-up after
the live checks pass.

Current metadata-only evidence from 2026-08-27 records that the Cloudflare UI
showed the dedicated credential as **Admin Read only** and exactly one bucket in
the current account, uniquely named `leaderbot-images`. No access-key or secret
value was captured. This is provider-side operator evidence only; it neither
proves which credential is installed in Fly nor replaces startup/readiness
evidence.

The protected deployment of the reviewed candidate
`sha256:d2a2be7a61d7668ec1665ab459eee2b0717020c0542a78a7faccd494a68c47cc`
failed. Its rollback completed and the restored baseline is healthy, so this
digest is not deployed-runtime evidence and the manifest must not advance to
`runtime_deployed`. Build run `33069256896` subsequently produced and attested
replacement candidate
`sha256:3f2861c2ddc373ae777122f9b6cbac0f333c7ce65c094cc5fd2dbccfdf6df1e9`
from reviewed source `16b18195646fe2db8adc70a80e60616c50b6bc7c`; the
manifest previously recorded that exact pair and retained the healthy legacy
rollback. It never became deployed-runtime evidence and is superseded by the
startup-ordering candidate below; do not dispatch the old digest.

Protected run `33080233054` stopped before production mutation because the
current Machine metadata no longer matched the recorded predecessor. The live
comparison after two releases during the 2026-08-27 credential rotation showed
the exact legacy image, reviewed configuration, region, scale and process group,
with Fly tool metadata `2026.8.27-dev.1787839287`. The temporary
`runtime_reviewed` predecessor records that exact value so the next protected
rollout can replace it with the pinned deployment tool. This does not allow
another development build and the exception no longer applies after
`runtime_deployed`.

Build run `33092823815` produced replacement candidate
`sha256:99ea65710abb9a2294dcaf02cf76f57b240cb153a69e6020b68a470278103a8d`
from reviewed startup-ordering fix
`6a7d0431e1e02076a2db7fcf12c8358d7fbf33cd`. GitHub provenance attestation
`43467733` binds that digest to the exact source and protected builder.
Protected deploy run `33101076132` proved the artifact and source but the
runtime refused startup before binding its port. The workflow restored reviewed
legacy digest
`sha256:334f78b92816a92e302a66c4d08742c28361a718b190227d3dbf7b933350cc28`,
verified its captured configuration, and public `/healthz` returned `200`.
Digest `99ea...` is not deployed-runtime evidence and must not be dispatched
again. PR #451 then added bounded metadata-only diagnostics for configuration,
Redis connection and readiness, app construction, the R2 lifecycle preflight,
and server binding. Trusted build run `33104393266`, attempt 2, produced
diagnostics runtime
`sha256:a6bb22fcdbdfa6cc211afabfae86cc2423f501e589113f2f0a7e32db0f22083d`
from reviewed main source `1da8da74f301fb368563cd094912e159d3bf6998`;
GitHub provenance attestation `43482590` binds the exact pair. Attempt 1
stopped before building because exact-source main CI was still in progress.
Protected deploy run `33105621166` admitted that exact artifact and source, then
failed closed in startup phase `r2_lifecycle_preflight`. The safe phase record
proved configuration, Redis connection and readiness, and app construction had
passed. Read-only inspection confirmed that the production bucket had only the
default multipart-abort rule and lacked all three required 30-day prefix
expiration rules. The workflow restored and verified legacy digest `334f...`;
public `/healthz` returned `200`, exact recovery run `33106363152` passed, and
completed-run reconciliation `33106369992` passed. The manifest therefore
returned to `awaiting_attested_runtime`; digest `a6bb...` remains failed rollout
evidence and is not dispatchable.

The owner subsequently approved the retention boundary. Cloudflare stored the
three enabled 30-day rules for `inbound-source/`, `generated/images/`, and
`generated/videos/`. A credential-separated, read-only
`GetBucketLifecycleConfiguration` request returned HTTP `200` with exactly
those three required rules plus the existing multipart-abort rule; every
required rule reported the exact prefix, `Enabled`, and `30` days. Trusted build
run `33107224397` then produced runtime digest
`sha256:27dd75daaa30dac5a279fc097a57c14133efb419cbdbbd1fdefba26a21ffeace`
from reviewed main source `cf099e654d289186416b00500cb8f975cbdd906b`.
GitHub provenance attestation `43489246` binds the exact pair. This manifest
first advanced to `runtime_reviewed`. Protected deploy run `33110415900`, from
main commit `19ae52f90a683b2f975823a68d785608a7d8fbec`, then deployed that exact
digest with identity `deploy-33110415900-1`. The settled live state contains
exactly one started Machine in `ams`, no drift, `/healthz` `200` with exact body
`ok`, and `/readyz` `200` with `ok=true` and `rateLimiter=shared_redis`.
Rollback and recovery were correctly skipped. This reviewed follow-up records
`runtime_deployed` while retaining legacy digest `334f...` as the sole rollback.

### Initial credit-provisioner bootstrap

The protected credit-schema workflow needs one narrowly scoped MySQL
provisioner before its first 0017/0018 run. Create it only with the reviewed
one-shot helper after the manifest is frozen at `expand_pending`, application
deployment is disabled, and the migration bridge is the sole rollback. The
operator must supply the exact clean `main` commit and the ID of a fresh
`created` snapshot of the reviewed 10 GB production database volume:

```bash
node scripts/provision-image-gen-credit-provisioner.mjs \
  --expected-head <exact-40-character-reviewed-main-sha> \
  --recovery-snapshot-id <exact-reviewed-fly-volume-snapshot-id>
```

The helper reruns `production:validate` and exact-source CI, rechecks the
reviewed database Machine, image, private address, encrypted mount, volume, and
snapshot, then holds one MySQL advisory lock across exact prior-publication
reconciliation, orphan detection, account creation, exact-grant verification,
local tunnel proof, and GitHub environment secret publication. A retry preserves
an existing exact, unlocked account with exact grants and the protected secret
name; the protected schema workflow remains the first consumer that proves the
stored, unreadable URL actually connects. It sends a new URL to `gh secret set`
only through stdin.
It never prints the database account, URL, password, grants, snapshot identity,
or command errors.

Before the first production use of this reviewed version, record that no older
bootstrap helper or `gh secret set/delete` process is running and that no prior
unsafe helper invocation removed an account while a remote secret write was in
flight. This clean-first-use/quiescence proof is required because GitHub does
not expose a pending secret write. The helper treats any managed account with an
absent secret as an ambiguity sentinel: it keeps the account, performs no new
mutation, and returns cleanup-incomplete. No finite secret-absence interval
authorizes account rotation. Once secret publication may have started, every
later failure likewise preserves both the account and possible secret so a
delayed write can never point at an automatically deleted credential. Do not
manually delete either side; use a separately reviewed recovery.

This one-shot helper requires local `flyctl v0.4.94`, the exact version used to
review its Machine, volume, and snapshot JSON contract. The later protected
schema workflow continues to install and verify its separately reviewed
`flyctl v0.4.85`; do not replace that workflow pin as part of this bootstrap.
Run `npm run image-gen:install` before the helper so its reviewed `mysql2`
client is already present. The helper never installs packages after a database
mutation has started. Use a clean checkout with the existing authenticated
`flyctl` and `gh` sessions; no token or database credential is a command-line
input.
Use the operator's existing authenticated `gh` session; the helper reads that
token only into the exact-source CI child process. Never paste, export, or add a
GitHub token to this command.

Only these fixed output markers are valid:

- `credit_provisioner_ready`: the exact account was created and reverified, or
  an exact prior publication was reconciled without rotation; the protected
  secret name is present. GitHub does not expose the stored value, so the
  protected schema workflow is the first consumer that proves the stored URL
  parses and connects;
- `credit_provisioner_bootstrap_failed`: a read-only preflight rejected the
  operation before mutation, or cleanup proved every helper-started mutation
  absent. Pre-existing state can still require review;
- `credit_provisioner_bootstrap_cleanup_incomplete`: cleanup could not prove
  a pre-publication mutation absent, a managed orphan was retained, or
  publication may have started and both sides were deliberately preserved.
  Stop and obtain a reviewed recovery before dispatching the schema workflow.

A timeout, interrupt, authentication failure, or tunnel failure before secret
publication may start uses bounded account cleanup. Once publication may have
started, an ambiguous GitHub mutation preserves the account and possible secret
and returns cleanup-incomplete. Do not paste root SQL, account names, passwords,
grants, or a database URL into a shell, GitHub field, issue, log, or chat. Do
not create the secret manually and do not dispatch the schema workflow after
either failure marker.

### Image-gen database migration gate

The production database is verified at `0018_credit_checkout_reservation` by
protected run [34339825855/1](https://github.com/Dj-Shortcut/openclaw-facebook/actions/runs/34339825855)
on source `ea680af1061901436fdae4e59397365ce6949f36`, completed
`2026-09-09T10:41:12Z`. The pre-credit snapshot was restore-tested and temporary
SUPER was revoked. The bound repair token and GitHub secret were retired with
`repair_exec_token_retired`. The final runtime was built and attested by
[34342883040/2](https://github.com/Dj-Shortcut/openclaw-facebook/actions/runs/34342883040)
from `80703910131e227d1d683b1f5b6287c8bff241de`, with digest
`sha256:1d80d6bce5fdbd7486f31d6223ca87ac7a50d075661ec48ae0f3d536eb8e5b36`.
It rejects pre-credit schemas and accepts the exact 0018 contract. Restricted
principal staging [34345293602/2](https://github.com/Dj-Shortcut/openclaw-facebook/actions/runs/34345293602)
on manifest source `c784e496cf8e629b87dd8b31c28bfbbe989a70b6` passed the exact
candidate privilege and trigger checks, then staged `DATABASE_URL` at
`2026-09-09T11:53:32Z`. Its metadata artifact digest is
`sha256:d3f807a17cc0e5d051e2d5aa476d600bbdf8395dc338c745073995f5930403e8`.
Attempt 1 had stopped before staging because three unchanged legacy billing
triggers named a runtime definer without `TRIGGER`. The separately reviewed
DBA repair above completed at `2026-09-09T11:47:26Z`: exact canonical bodies,
a separate locked definer, only the two prescribed table-grant sets, and all
other 0018 triggers unchanged. Fresh encrypted snapshot
`vs_zGGOJgmJAKGKfqMJklNp6` has digest
`0e17cf05d01b0639756fc438d285735130edb03dd2d99b1df12562af1398c1b0`;
this extra pre-repair snapshot was created, not independently restore-tested.
Runtime grants and commercial flags were unchanged. Staging success does not
prove the deployed frontend, credit grant, or a completed payment.
The manifest now binds the staged principal to `runtime_reviewed`, with the
bridge retained as the only rollback. The owner explicitly approved this rollout
on 2026-09-09; it still requires normal PR review and exact-source CI before
deployment, and does not enable checkout or live payments. Application Machines
still run the bridge; resume at step 10, not by repeating the
completed schema expansion or runtime build. The protected schema workflow
remains the only permitted path for the reviewed 0017/0018 migrations; no
application deploy, shell command, or ad-hoc Machine may change the production
schema.

### Repair a staged runtime database hostname

Run `34353109061/1` (2026-09-09) failed before replacing any app/worker
Machine. The attested runtime's mysql2 URL parser retained square brackets
around the private IPv6 hostname, producing `getaddrinfo ENOTFOUND`. The earlier
staging probe used the loopback tunnel instead of that production URL. Both
the candidate and bridge release-command checks rejected the staged URL; all
four original Machines retained the healthy bridge, and exact restored-config
verification plus `/healthz` and `/readyz` passed.

For this exact `runtime_reviewed` condition, use only the protected manual
`repair-image-gen-runtime-database-host.yml` workflow from green reviewed main.
Before dispatch, the responsible operator must reserve an exclusive secret-change
window through cleanup: no direct Fly CLI/API/dashboard credential changes or
external rotation jobs may run against this app. The required
`exclusive_secret_window=true` input records that operational confirmation;
the protected production approval must verify it. Repository mutation workflows
already share the same concurrency group. Fly's secret update API has no
compare-and-set field, so this is an operator coordination requirement, not an
atomic vault lock. Do not dispatch when other writers cannot be excluded.
It does not create or rotate a database principal, widen privileges, change
schema, deploy the app, or enable payments. It starts one auto-destroying,
ten-minute isolated Machine on the attested runtime with a sleep-only entrypoint,
no services and no volumes. A bounded SSH command validates the staged account
fingerprint, exact database Machine/private IP and database name, substitutes
the exact `<machine-id>.vm.<database-app>.internal` hostname, and requires that
DNS resolve to the same private IP. Both the exact artifact schema verifier
and the synthetic, rolled-back billing-trigger probe must pass through that
hostname. The resulting credential travels only in process memory from SSH
stdout to `flyctl secrets import --stage` stdin, never in arguments, files,
application logs or artifacts. A changed vault digest or deployment status
observed immediately before staging aborts; that check alone cannot prevent a
write racing the import. Cleanup polls for delayed probe creation for up to two
minutes, removes only its exact random marker, and requires two separated absent
observations. Unknown creation/cleanup remains a failed run, with the ten-minute
auto-destroy as a backstop, not successful cleanup evidence. The unchanged
production baseline is reproved only after confirmed cleanup. Only metadata is
retained. An interrupted/ambiguous stage requires
inspection, not an automatic replay or a new credential.

Probe creation submits the attested image digest unchanged to the fixed Fly
Machines API using the existing image-gen app-scoped deploy token. A read-only
`--build-only` reproduction on pinned flyctl 0.4.85 showed its image resolver
appending a second `@sha256:` suffix to this digest reference. The helper avoids
that resolver only for creation; all inventory, verification, staging and cleanup
guards remain. Creation has a sixty-second timeout, rejects redirects, never
automatically retries, and discards response bodies. No broader token, database
privilege or mutable image tag is required by this correction.

Future principal staging uses the same machine-specific internal hostname.
This is an address-format correction, not completion of the runtime rollout
or permission to expose a checkout. Resume step 10 after successful repair.

Use this exact sequence:

1. **Open the reviewed transition.** In a dedicated manifest PR, set the
   transition to `0016_expand -> 0018_credit_checkout_reservation`, state
   `awaiting_attested_bridge`, keep the exact settled 0016 runtime as
   `legacyBaseImage`, disable deploys, and retain only that image as rollback.
2. **Build the bridge.** After that PR is green and merged, dispatch `Build
trusted production artifact` with `image-gen-bridge`. The workflow proves
   that the bridge keeps the exact settled application runtime, carries only
   the reviewed 0017/0018 migration material and reversible billing-trigger
   preflight, supports all three declared phases, and attests its source plus
   exact base digest.
3. **Review and deploy the bridge.** In a separate manifest PR, record the
   bridge digest and its build-source commit with state `bridge_reviewed`.
   After green CI, deploy that exact digest through `Deploy production` and
   prove every app and worker Machine runs it. Commercial, paid-credit, and
   Mollie exposure flags remain off.
4. **Freeze deploys.** In another reviewed manifest PR, set state
   `expand_pending`, disable application deploys, and retain only the bridge as
   recovery image.
5. **Bootstrap the initial provisioner.** Create a fresh snapshot of the exact
   reviewed production database volume, wait until Fly reports `created`, and
   select its exact ID only while it is less than one hour old. Run the
   one-shot helper above from exact clean reviewed `main` with that snapshot
   ID. Accept only `credit_provisioner_ready`; either other fixed marker stops
   the transition. Do not paste a secret or execute manual SQL. This bootstrap
   snapshot provides a fresh recovery point before account creation; the helper
   does not restore-test it. It is separate from the workflow's own pre-DDL
   restore-tested snapshot in the next step.
6. **Back up and prove recovery.** Only after the bootstrap is ready, dispatch
   `Apply reviewed image-gen credit schema`. The protected workflow first
   proves every Machine is the attested
   bridge and the live database is the exact 0016 base. It creates a fresh
   encrypted snapshot only after verified temporary-SUPER revocation, restores
   it into an isolated encrypted volume, runs MySQL integrity checks, uploads
   metadata-only recovery evidence, and removes the temporary restore Machine
   and volume. The success check binds the actual Machine image digest and
   shell command to the reviewed image and the runner's exact probe hash;
   an unrelated command returning zero is not restore proof.
7. **Apply only 0017 then 0018.** The same protected workflow applies only the
   reviewed credit migrations and verifies the exact final 0018 contract from
   the bridge. A resume must name the exact earlier recovery run and attempt;
   the snapshot, database, migration manifest, schema contract, bridge digest,
   and bridge source must all still match, including verified absence of
   temporary `SUPER` in the recovery snapshot. Unknown or partial shapes fail
   closed.
8. **Build the final runtime.** In a reviewed manifest PR, record the successful
   schema phase and state `runtime_build_pending`, leaving deploys frozen on the
   bridge. Then dispatch `Build trusted production artifact` with
   `image-gen-runtime`. The image must reject pre-0018 schemas, accept only the
   exact 0018 contract, and receive trusted provenance for its immutable digest
   and build-source commit.
9. **Review the immutable runtime before staging credentials.** In a separate
   manifest PR, record that digest and its artifact build-source commit, set
   state `runtime_principal_pending`, keep deployment disabled, and retain the
   bridge as rollback. This manifest-review commit is expected to be later than
   the artifact build-source commit; they must not be forced to the same Git
   SHA. The protected staging workflow requires green CI for both commits,
   verifies the immutable image label and attestation against the recorded
   artifact source, runs the exact trigger/runtime privilege probe through the
   newly created restricted principal, and stages `DATABASE_URL` without
   restarting a Machine.
10. **Review and deploy the staged principal.** Record the metadata-only staged
    principal fingerprint in another reviewed manifest PR, set state
    `runtime_reviewed`, enable deployment, and keep the bridge as the only
    application rollback. `Deploy production` must prove the exact candidate
    image, configuration, and deployment identity, then run the reviewed probe
    through the staged principal on every desired app and worker Machine before
    `/healthz` and `/readyz` may complete the rollout. A failed rollout restores
    the bridge and its captured configuration; the 0018 schema remains in place.
    Fly SSH executes the command directly, not through a shell: pass the
    principal fingerprint using `env EXPECTED_RUNTIME_PRINCIPAL_SHA256=... node ...`,
    never a bare leading assignment. Run `34459197149/1` reached all four
    runtime Machines but that malformed probe command triggered a verified
    bridge restore before principal/readiness evidence could be completed.
    The corrected rollout `34461561679/1` passed on all four Machines under
    `deploy-34461561679-1`. Its final `image-gen-release-34461561679-1` artifact
    (not the earlier rollback artifact) contains the completed
    `runtime-principal-cutover.json` with health/readiness no longer pending.
    This proves runtime cutover, not checkout activation or a Mollie payment.
11. **Settle the final runtime before principal cleanup.** Record a healthy
    final-schema runtime predecessor and move to `complete` only in a later reviewed
    manifest PR that removes the bridge from the rollback allowlist and retains
    at least one exact 0018 runtime rollback. Do not expose a Mollie checkout
    while the only rollback is the migration bridge. This settled manifest is a
    prerequisite for the protected obsolete-principal cleanup workflow; moving
    to `complete` does not itself enable paid credits or checkout.
    The owner approved this exact rollback-plan change on 2026-09-10, which
    first replaced the migration bridge with runtime `1d80d6bce5fd...`, built
    from `80703910131e227d1d683b1f5b6287c8bff241de`, under settled identity
    `deploy-34461561679-1`. A later owner-approved settlement replaced that
    entry, so the current rollback point is runtime `f2fa9d60e1fc...`, built
    from `b9caea7951b44d1f97bbd1bc742c25aca68264e9`, with settled identity
    `deploy-34496956631-1` and config SHA-256
    `05ffded5fb93abca68e275fe174f20db55f9e0dd1a679cd94c6378fc10053380`.
    Read the exact current values from `deploy/production/apps.json`.
    This approval does not authorize the account-retirement operations below.
    Their per-Machine probes must also use `env` before the principal assignment;
    both manual cleanup workflows and their exact-command checks enforce this.
12. **Retire the obsolete broad runtime principal.** Only after every desired
    Machine reproves the restricted principal under the settled deployment
    identity, run the protected cleanup workflow to lock the exact obsolete
    broad principal. Preserve its protected unlock path for at least 24 hours,
    then use that exact lock evidence for a separately approved drop. Keep
    `IMAGE_GEN_DATABASE_PROVISIONER_URL` present through the successful drop,
    because the protected cleanup workflow still requires it.
13. **Retire the bootstrap provisioner.** After the obsolete runtime principal
    is absent, use only
    `.github/workflows/retire-image-gen-credit-provisioners.yml`: run `lock` to
    bind every exact reserved `lbcp_*` account to one database-backed cohort,
    retain the protected `unlock` recovery path for at least 24 hours, then run
    `drop` with the exact lock-run evidence and prove the managed inventory
    empty. The workflow rejects `expand_pending`, a retained migration bridge,
    mixed account cohorts, and stale or incomplete evidence. Only after the
    successful drop artifact may an authorized repository owner delete the
    exact `production` environment secret
    `IMAGE_GEN_DATABASE_PROVISIONER_URL`. Then run `verify_secret_absent`; its
    two protected observations must prove the effective secret remains absent
    across the stabilization window. The retirement workflow never deletes a
    GitHub secret itself and is not part of the bootstrap helper. Do not replace
    this sequence with manual SQL or an unreviewed secret-field edit.
14. **Review bounded Test Mode exposure separately.** Irreversible credential
    retirement remains incomplete until both cleanup paths have metadata-only
    success evidence. Eligible Messenger users may exercise the existing Test offer
    before those drops only through the explicit activation contract below.
    The two 24-hour recovery windows before deletion remain unchanged. Schema
    state `complete`, a successful historical lock, and this sequencing
    exception are not payment-readiness evidence. Live billing remains off.

The optional image-gen manifest object `creditTestActivation` records
`state: "bounded_test"`, `obsoletePrincipalSha256` (the SHA-256 of the exact
old runtime account name), and the immutable original operator anchor described
above. It is a reviewed request, not execution evidence.
Reviewers must match that hash to the actual
old runtime/cutover and protected cleanup evidence; never choose an arbitrary
or newly generated hash. An activation PR must retain the exact
healthy 0018 runtime predecessor, runtime-only rollback entries, and a proven
rollback configuration with both checkout and paid admission off, and drain,
notifications and reconciliation on. After any provider transport, a drain-off rollback is unsafe
and fails the runtime's durable-activity guard.

The reviewed operator artifact reference and desired Test exposure flags may
share one configuration PR while the actual Fly Machines remain on the exact
checkout-off predecessor. Merge does not deploy either workflow. First run the
protected Test processing operator on that unchanged predecessor. Normally
confirm its successful receipt before dispatching `Deploy production` for the
desired image/configuration. If the response is lost, that same protected
deployment's read-only proof path must recover the exact original committed
audit or stop before Fly apply; never dispatch another enable mutation to
resolve the ambiguity. The shared deployment lock prevents overlap; it
does not replace this ordering. The deployment proof must independently verify
the original committed activation audit and enabled epoch as well as fresh
account/session and runtime-principal proof. Keep live billing and the manual tester restrictions
off throughout this Test Mode transition.

The following inspection was merged in PR #517 after disposable MySQL validation
passed on PR run `34485670813` and main run `34486831012`. The owner separately
authorized the exact inspection grant; application and effective-grant readback
succeeded on 2026-09-10 at `15:44:48Z` for the existing managed provisioner.
No credentials, customer data or application runtime rights changed. This
one-off access preparation is not activation evidence: the protected job must
still prove its actual credential consumer and fresh account/session state.
It uses the existing
protected provisioner over one pinned connection through the exact selected
Machine's Fly tunnel. The Fly credential selected for the proof supplies
metadata and tunnel access. In addition to its unchanged base profile, the inspection requires
exact column-level `SELECT (NAME, TYPE, PROCESSLIST_ID, PROCESSLIST_USER)` on
`performance_schema.threads`, without grant option. This grants no SQL-text,
client-host or customer-content inspection and no extra bot privileges. Ordinary
maintenance accepts the original profile or that exact extension; bootstrap
still creates only the original profile. Never substitute `PROCESS`, table-wide
`SELECT`, another token or an unverified partial census.

The collector brackets its session inventory with connection counters and checks
the account's locked/absent state before and after. It rejects unstable,
incomplete, unsupported or unavailable observations. Transient connection IDs
and total session counts are internal checks, not durable activation identities.
The provisioner credential is present only in the two conditional proof steps
and is removed from all Fly/runtime-probe subprocess environments. The inspection
does not grant its own access or authorize applying that grant in production.

Only this explicit request would run the additional privileged inspection in
`Deploy production`; ordinary dark deployments do not receive those additional
credentials or perform those checks. `image-gen-credit-test-proof.mjs` must
use only explicitly authorized access, never grant or create
access, and never change accounts or read customer rows. The database
account/session checks are read-only. The app-side check reuses the existing
reviewed billing-trigger probe: it performs synthetic metadata INSERT/UPDATE
operations and rolls them back. It is not a wholly read-only SQL probe, and
its success requires no persistent user or financial changes. The protected job
binds the exact GitHub source/run/attempt, settled predecessor and release
watermark, every app/worker's restricted-principal probe, and the reviewed
database Machine/volume. It separately checks the obsolete account is locked
or positively absent after its approved drop, and its surviving session count
is zero. The evidence distinguishes `locked` from `absent`. Session inspection
reads only `NAME`, `TYPE`, `PROCESSLIST_ID` and `PROCESSLIST_USER` from
`performance_schema.threads`; it neither requires `PROCESS` nor reads query
text. It requires Performance Schema and one-thread-per-connection handling,
checks its own pinned session, and matches distinct client sessions against
stable `Connections` and `Threads_connected` counters. Only the two explicitly
recognized internal daemon identities are excluded from the client count.
Missing instrumentation, unknown session types, unstable counters or unavailable
metadata fail closed rather than proving zero obsolete sessions. The same protected run
then repeats current checks and consumes its own evidence, rejecting evidence
older than 15 minutes, another run/source, a changed identity or topology,
an unlocked account, or surviving sessions. Both steps execute under the
existing shared deployment lock. This avoids treating an older lock artifact
as proof after a later unlock or release. No account is killed or dropped by
this inspection. Failure leaves exposure unchanged and requires investigation.
This proves closure of the specified obsolete runtime account only. Audited
provisioner accounts remain administrative recovery access used exclusively
inside the existing protected operator workflows until their later retirement;
the application must never receive their credentials. It is not proof that
all administrative database access has been removed.
The detailed proof is runner-local and is consumed within that same protected
run; it is not uploaded or retained after the runner finishes. Workflow logs
contain only fixed proof markers. A successful proof is not payment or image
delivery evidence.

The activation contract requires `MOLLIE_MODE=test`, legacy and live billing
off, drain/notification/reconciliation on, no manual tester restriction, and
the existing offer and cost caps. Enable paid admission before checkout.
For this bounded initial activation, use the approved Test-only protected
operator workflow above with the manifest-pinned request and epoch 1 to enable
the DB control and lanes at epoch 2. A separate admin enable or a later
disable/re-enable is not this original protected activation proof. Do not
fabricate profile attestations or replace this with ad-hoc SQL. Verify existing control/lane inventory and
notification/reconciliation readiness before exposure. Missing registration
requires a separate scoped operational change.

After the test, close checkout and paid admission through a reviewed config
deployment while retaining the wallet and financial safety drain. Remove the
reviewed Test request only after that shutdown is proven. The obsolete-account
cleanup workflow rejects `unlock` if the manifest still has the request or any
Machine, including a stopped Machine, still has a paid/checkout exposure flag.
Resume irreversible retirement with its existing exact identity/evidence and
24-hour rules; never rewrite old evidence to fit a later deployment identity.

Before paid-credit exposure, set the non-secret
`CREDIT_CHECKOUT_HMAC_ACTIVE_KEY_ID=k1` beside the dedicated Fly secret. A later
rotation must deploy the new active ID/key together with every still-required
predecessor in `CREDIT_CHECKOUT_HMAC_PREVIOUS_KEYS`. Readiness rejects a
malformed or duplicate keyring entry, but does not impose a fixed predecessor
count because purchased credits do not expire. The runtime resolves an existing
wallet by its exact persisted Messenger subject before selecting the retained
key. Never remove a predecessor until no non-erased wallet or
provider-resolution proof uses it; removal is a fail-closed incident, not a
wallet migration.

The owner-directed Test Mode journey requires no tester registration. In the
reviewed activation change, leave `MOLLIE_CREDIT_TEST_CHANNEL_CONNECTION_ID`,
`MOLLIE_CREDIT_TEST_BINDING_EPOCH`, and `MOLLIE_CREDIT_TEST_PRIVACY_EPOCH` all
empty. The old `MOLLIE_CREDIT_TEST_USER_KEY_HASH` setting is ignored and may be
removed during secret cleanup. Eligible Messenger users on the owner Page may
then use the same checkout path. Each intent, capability, payment and wallet
still binds the actual user, channel connection, Page binding and privacy epoch
automatically; this is not an anonymous shared wallet or an unbound payment
URL. Consent, the messaging window, quota and budget admission remain
mandatory. The source change alone does not activate checkout: the protected
activation, payment workers and production evidence gates above remain open.

Set the non-secret `MESSENGER_PAID_IMAGE_PROVIDER_MAX_COST_USD=1.00` in the same
reviewed Test Mode activation. This is a conservative reservation against the
global, monthly and per-user provider spend caps before a paid image request
starts, not the provider's final invoice cost. Re-review the value whenever the
model, quality, size or source-image policy changes; readiness fails closed if
paid credits are enabled without a positive finite value.

Do not type migration commands into a production shell and do not start an
ad-hoc migration Machine. Normal releases use the image's compatibility check;
the protected schema workflow is the only production path that changes this
database.

Application rollback after step 7 leaves the successfully applied 0018 schema
in place and may use only the reviewed migration bridge or a runtime explicitly
reviewed for 0018. Never blindly restore the pre-migration snapshot after
production writers continued: that would silently discard later writes. A
production restore requires point-in-time recovery to a verified boundary, or
a coordinated writer pause with a durable buffer and a proven replay plan.
Otherwise preserve the database and recover forward.

### Messenger queue two-phase rollout

The queue namespace switch is two releases, never one mixed code/config change.

Phase A — bridge image, v1 writes:

1. Build and review the bridge image that reads both v1 and v2.
2. Set image-gen `reviewedImage` to that exact digest. Keep the last proven live
   v1 image in `reviewedRollbackImages` for this phase only.
3. Add the bridge digest to `generationQueueV2ReaderImages`.
4. Keep both `generationQueueWriteVersion` in the manifest and
   `MESSENGER_GENERATION_QUEUE_WRITE_VERSION` in `apps/image-gen/fly.toml` on
   `v1`.
5. Deploy, then confirm every app and worker Machine runs the bridge digest.
   Check health, readiness, v1+v2 queue counts, processing leases, dead letters,
   privacy erasure, and normal image delivery before continuing.

Phase B — config-only v2 activation:

1. Use the same fully deployed bridge digest; do not include application-code
   changes.
2. In one reviewed PR, change both queue write-version fields to `v2`.
3. Remove every older v1-only digest from `reviewedRollbackImages`. Every digest
   that remains in `reviewedImage` or `reviewedRollbackImages` must also appear
   in `generationQueueV2ReaderImages`; repository validation blocks otherwise.
4. Deploy and repeat the queue and delivery checks.

A Phase-A failure may restore the captured older v1 image because producers
still write v1. After Phase B starts, the rollback floor is the bridge image:
restore that same dual-reader image with the captured v1 write configuration.
Never restore a v1-only reader after any v2 job may have been accepted.

Pre-deploy drift that the selected `fly.toml` can safely reconcile is reported
as a warning. Detached Machines, unknown process groups, scale/VM drift, and
gateway volume drift stop the deployment. A previous image-gen digest is
permitted only during pre-deploy validation when it is explicitly listed in
`reviewedRollbackImages`; this lets a newly reviewed digest roll out without
making an arbitrary or known-bad current release rollback-safe. Post-deploy
digest drift is blocking. Before deployment, mutable Fly release tags are
resolved to one immutable digest. The active image and identity must match the
reviewed rollback config already committed for that digest. Any failed
deployment or post-deploy check uses the job's explicitly reserved rollback
budget to restore the allowlisted image, reviewed configuration, and explicit
desired scale.

Image-gen is temporarily stricter: its production privacy-boundary release is
ahead of `main`, so the workflow requires an explicitly reviewed immutable
`registry.fly.io/leaderbot-fb-image-gen@sha256:...` value in `rollback_image`.
Do not re-enable image-gen source builds until that source has been reconciled,
tested, and reviewed. The pinned completion-readiness overlay exists only to
correct the release-344 nested-prefix scan without rebuilding older source.
The currently reviewed overlay digest is recorded in
`deploy/production/apps.json`; rollback artifacts captured after this repair
must point to that overlay or a later reviewed image, not unpatched release 344.
Before changing `reviewedImage`, add the previous digest to
`reviewedRollbackImages` only if it is independently known safe. Captured
image-gen rollback images are checked against the current reviewed image and
that allowlist before deployment starts, so release 344 can never become an
automatic rollback target.
The overlay depends on its pinned Fly registry base remaining available and
must be re-pinned for every legitimate image-gen release. The Leaderbot
production owner must reconcile the privacy-boundary source into `main` and
delete the overlay by 2026-09-30; `docs/operations/todo.md` tracks this removal.

The Meta callback check uses `META_GRAPH_VERSION` with an explicit `v21.0`
default. The production owner must review and bump that pin before Meta retires
v21.0 on 2027-01-21; do not rely on Meta's automatic version fallback. The
manifest also owns the complete allowed subscription-object and field set;
additional Meta objects or webhook fields are blocking scope drift and require
a reviewed manifest change.

## Rollback

Deployment or post-deploy verification failures start a bounded rollback step
in the already approved production run. It restores the exact immutable image
from `rollback-image.txt`, the checked-in reviewed `before.fly.toml`, and the
manifest's desired scale. The same run keeps the per-target deployment lock
until this recovery is verified. A cancelled or otherwise completed
non-successful run is checked again by the completion-recovery workflow; a
manual fallback requires the exact run ID, attempt, target, protected-main
recovery environment, and durable rollback artifact. It does not add a human
approval wait. Old or unrelated runs fail closed.
Image-gen recovery compares its captured `rollback-schema-phase.txt` with the
exact interrupted manifest and reviewed rollback image before any mutation. It
never opens a database tunnel, receives a database URL, or queries a customer
table.
The deploy run remains failed so the incident is visible and its artifacts
record both releases.

The disabled gateway has no manual rollback shortcut. Its later reviewed
bootstrap/rebaseline transition must first prove and record the live identity,
immutable image, exact volume attachment, and complete Machine configuration;
only that transition may establish its initial rollback point. For image-gen or
storage-proxy, promote the new release to that target's `reviewedImage` and
retain only independently reviewed previous digests in
`reviewedRollbackImages`. The workflow validates both operator input and every
pre-release capture before any deploy. Approval, canonical configuration, drift
checks, relevant Meta verification, and smoke checks still apply. Do not restore
a release by starting an ad-hoc Machine.

## Stateful gateway exception

The gateway currently has important OpenClaw state on a Fly Volume. Do not
converge, destroy, or replace detached gateway Machines until the volume state
has been backed up, migration has been rehearsed on a copy, and the canonical
Machine-volume attachment is explicitly approved. The pre-deploy drift gate is
intentionally fail-closed while this remains unresolved.

### Gateway quiescence observation

The canonical owner Page callback now points directly to `apps/image-gen`, but
that callback proof alone does not authorize stopping the legacy gateway. The
scheduled production uptime workflow must not probe the gateway during the
zero-traffic observation window; it continues to monitor image-gen and the
storage proxy.

The observation duration is fixed in advance at exactly 168 continuous hours,
or seven 24-hour periods. The clock starts only when this duration contract is
merged to `main`, not at the earlier probe-removal merge. Record that contract's
exact merge SHA and UTC timestamp in `docs/operations/todo.md`; PR creation time
and gateway logs collected before that point do not count. Collect metadata-only
ingress evidence without calling the public gateway endpoint. Keep overlapping
captures if the provider exposes only a bounded log window, and never record
message content or user identifiers. Any evidence gap, gateway probe, gateway
Machine mutation, or drift away from the canonical direct Page callback resets
the full 168-hour clock. The quiescence changes do not stop, scale, redeploy,
delete, or otherwise mutate any gateway Machine, secret, or volume. Those
actions remain separate, reviewed retirement steps with their own rollback and
retention evidence.

Update (2026-09-16): all four gateway Machines are stopped, so this method no
longer produces evidence. A stopped app receives nothing, which is quiescence,
not proof that no caller remains. The window that started at
`2026-08-30T17:44:08Z` is void, because the approved Machine stop recorded the
same day cannot be placed before that start and a Machine mutation resets the
clock. Do not start Machines again only to satisfy this section. Record the
replacement retirement evidence chosen in `docs/operations/todo.md` instead.
Keep this section for any gateway that is running again.

The manifest contract has four stages:

1. `awaiting_rehearsal` binds the observed legacy Machine/image/volume tuple,
   keeps configuration hashes unresolved together, and permits no reviewed
   recovery or successor.
2. `rehearsal_approved` requires all configuration hashes and exact trusted
   artifact provenance, but still permits no rehearsal success claim. Only this
   state may start the protected volume-copy rehearsal.
3. `rehearsed` additionally requires an encrypted `/data` restore in `ams` and
   metadata-only evidence that startup, isolation and rollback checks passed.
4. `settled` additionally requires separately reviewed recovery and successor
   identities and configs. Even this state does not enable deployment in the
   current transition; that needs a later reviewed manifest/validator change.

The current protected workflow intentionally does not satisfy stage 3. It
records only that an encrypted clone was mounted, the reviewed image started
and restarted with a credential-scrubbed production-shaped Facebook
configuration, disabled transports, empty config/shell credential sources, no
cloud-worker profiles and an empty temporary runtime state, while the live
baseline remained unchanged. The artifact therefore keeps `startupPassed`,
`tenantIsolationPassed`, and `rollbackPassed` false. It does not exercise
the loaded Facebook plugin runtime plus `/readyz`, route isolation identities,
or start a reviewed recovery image. Without an explicit egress control it also
makes no claim that provider calls were absent. A later complete rehearsal must
prove those separate requirements before the manifest may move to `rehearsed`.

At every stage `historicalResources` forbids automatic deletion and preserves
unlisted Machines and volumes. Cleanup is a separate, human-reviewed operation
after the canonical state is proven; it is never an implicit side effect of
rebaseline, deploy, rollback or reconciliation.
