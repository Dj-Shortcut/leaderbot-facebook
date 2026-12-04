import fs from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { checkMetaCallbacks } from "./check-meta-callbacks.mjs";
import { checkProductionDeployNoop } from "./check-production-deploy-noop.mjs";
import { deployReviewedImageGen } from "./deploy-reviewed-image-gen.mjs";
import {
  allowsStorageProxyFirstTrustedBootstrapRestore,
  checkLiveFlyDrift,
  checkSettledLiveFlyDrift,
  classifyRecoveryReleaseCommandMachines,
  getReviewedArtifactSchemaSupport,
  getReviewedArtifactSourceCommit,
  getReviewedRollbackConfig,
  getReviewedRestoreConfig,
  getReviewedScalePlan,
  materializeSuccessorSourceRoot,
  referencesForbiddenFlyApiUrl,
  resolveImmutableReleaseImage,
  validateDeploymentEnabled,
  validateProductionRepository,
  validateTestPaymentOperatorWorkflow,
  validateRecoveryProtocol,
  validateReviewedImage,
  validateReviewedArtifactSchemaPhase,
  validateReviewedRollbackImage,
  verifyPageAuditRolloutWindow,
  verifyReviewedArtifactCi,
  verifySourceCi,
  verifyDeploymentCandidate,
  verifySettledBaseline,
} from "./validate-production-deployment.mjs";

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tempDirs = [];

function createRepositoryFixture({ boundedTest = false } = {}) {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "leaderbot-production-contract-"),
  );
  tempDirs.push(root);
  fs.mkdirSync(path.join(root, "deploy/production"), { recursive: true });
  fs.mkdirSync(path.join(root, "apps/image-gen"), { recursive: true });
  fs.mkdirSync(path.join(root, "apps/image-gen/server/_core"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(root, "apps/image-gen/scripts"), { recursive: true });
  fs.mkdirSync(path.join(root, "apps/image-gen/storage-proxy"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(root, ".github/workflows"), { recursive: true });
  for (const relativePath of [
    "deploy/production/apps.json",
    "deploy/production/rollback-configs/image-gen-28d862568aa3.toml",
    "docs/operations/production-deployments.md",
    "deploy/fly-gateway/Dockerfile",
    "deploy/fly-gateway/Dockerfile.route-guard-hotfix",
    "deploy/fly-gateway/runtime/package.json",
    "deploy/fly-gateway/runtime/package-lock.json",
    "package.json",
    "fly.toml",
    "apps/image-gen/fly.toml",
    "apps/image-gen/Dockerfile",
    "apps/image-gen/package.json",
    "apps/image-gen/scripts/credit-migration-definer-grants.mjs",
    "apps/image-gen/scripts/run-credit-migration-definer-grants.mjs",
    "apps/image-gen/scripts/run-production-migrations.mjs",
    "apps/image-gen/server/_core/imageService.ts",
    "apps/image-gen/storage-proxy/Dockerfile",
    "apps/image-gen/storage-proxy/fly.toml",
    "apps/image-gen/storage-proxy/index.ts",
    ".github/workflows/build-production-artifacts.yml",
    ".github/workflows/cleanup-image-gen-schema-probes.yml",
    ".github/workflows/cleanup-image-gen-migration-super.yml",
    ".github/workflows/cleanup-image-gen-runtime-principals.yml",
    ".github/workflows/retire-image-gen-credit-provisioners.yml",
    ".github/workflows/deploy-production.yml",
    ".github/workflows/database-inventory-diagnostic.yml",
    ".github/workflows/enable-image-gen-test-payments.yml",
    ".github/workflows/gateway-state-rebaseline.yml",
    ".github/workflows/image-gen-ci.yml",
    ".github/workflows/image-gen-migration-smoke.yml",
    ".github/workflows/image-gen-schema-transition.yml",
    ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
    ".github/workflows/repair-image-gen-runtime-database-host.yml",
    ".github/workflows/main.yml",
    ".github/workflows/production-uptime.yml",
    ".github/workflows/recover-completed-production-deployment.yml",
    ".github/workflows/reconcile-production-deployment.yml",
    "scripts/select-fresh-fly-snapshot.mjs",
    "scripts/fly-restore-probe-status.mjs",
    "scripts/fly-restore-probe-status.test.mjs",
    "scripts/image-gen-credit-migration-principal-repair-contract.mjs",
    "scripts/image-gen-credit-migration-principal-repair-contract.test.mjs",
    "scripts/image-gen-super-cleanup-exec.mjs",
    "scripts/image-gen-super-cleanup-exec.test.mjs",
    "scripts/image-gen-principal-prepare-driver.mjs",
    "scripts/image-gen-principal-prepare-exec.mjs",
    "scripts/provision-image-gen-credit-provisioner-exec.mjs",
    "scripts/repair-image-gen-credit-migration-principal.mjs",
    "scripts/retire-image-gen-repair-exec-token.mjs",
    "scripts/retire-image-gen-repair-exec-token.test.mjs",
    "scripts/image-gen-migration-super-cleanup-evidence.mjs",
    "scripts/image-gen-migration-super-cleanup-evidence.test.mjs",
    "scripts/image-gen-credit-provisioner-bootstrap-contract.mjs",
    "scripts/image-gen-credit-provisioner-bootstrap-contract.test.mjs",
    "scripts/provision-image-gen-credit-provisioner.mjs",
    "scripts/provision-image-gen-credit-provisioner.test.mjs",
    "scripts/retire-image-gen-credit-provisioners.mjs",
    "scripts/retire-image-gen-credit-provisioners.test.mjs",
    "scripts/image-gen-test-payment-operator.mjs",
    "scripts/image-gen-credit-test-proof.mjs",
    "scripts/image-gen-test-payment-activation-audit.mjs",
    "scripts/image-gen-test-payment-activation-audit.test.mjs",
    "scripts/verify-gateway-state-rebaseline.mjs",
    "scripts/validate-production-deployment.mjs",
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, relativePath)), {
      recursive: true,
    });
    fs.copyFileSync(
      path.join(repoRoot, relativePath),
      path.join(root, relativePath),
    );
  }
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
  );
  // Historical rolling/recovery scenarios model the previous two-per-group
  // capacity independently of the current lower-cost production plan.
  manifest.apps["image-gen"].desiredScale.app.count = 2;
  manifest.apps["image-gen"].desiredScale.worker.count = 2;
  fs.writeFileSync(
    path.join(root, "deploy/production/apps.json"),
    JSON.stringify(manifest),
  );
  // General mutation cases start from an explicitly closed exposure fixture,
  // independent of the reviewed desired activation stage in the real config.
  if (!boundedTest) {
    delete manifest.apps["image-gen"].creditTestActivation;
    fs.writeFileSync(
      path.join(root, "deploy/production/apps.json"),
      JSON.stringify(manifest),
    );
    const config = path.join(root, manifest.apps["image-gen"].config);
    fs.writeFileSync(
      config,
      fs
        .readFileSync(config, "utf8")
        .replace(
          /((?:MESSENGER_PAID_CREDITS_ENABLED|MOLLIE_CREDIT_CHECKOUT_ENABLED)\s*=\s*)"(?:true|false)"/g,
          '$1"false"',
        ),
    );
  }
  for (const app of Object.values(manifest.apps)) {
    for (const config of Object.values(app.reviewedRollbackConfigs ?? {})) {
      const destination = path.join(root, config.path);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(repoRoot, config.path), destination);
    }
    const settledPredecessor = app.reviewedSettledPredecessor;
    if (settledPredecessor?.path) {
      const destination = path.join(root, settledPredecessor.path);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(
        path.join(repoRoot, settledPredecessor.path),
        destination,
      );
    }
  }
  return root;
}

function createPhotoActivationFixture() {
  const root = createRepositoryFixture({ boundedTest: true });
  const manifestPath = path.join(root, "deploy/production/apps.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const app = manifest.apps["image-gen"];
  const image =
    "registry.fly.io/leaderbot-fb-image-gen@sha256:7165f3bac38c168f3b5d85e3153f7371388eeef7b5477c06f8eff63d9602cb8d";
  const source = "2bebfabd7e005e7dcb87c9a46cf3611c2b2a3dee";
  const predecessor = {
    identity: "deploy-35103111862-1",
    image,
    path: "deploy/production/rollback-configs/image-gen-7165f3bac38c-deploy-35103111862-1.toml",
    sha256: "4311fd1f4a6075a16ee16f08d83aadf63447bbc439044eb256f2206a37c44d99",
  };
  const desiredConfig = {
    path: "deploy/production/rollback-configs/image-gen-7165f3bac38c-deploy-35108204745-1.toml",
    sha256: "0e1d34112abbd08362361820ba585e89807ebbcce4a5a6700f1eaaa23f09714a",
  };
  const darkConfig = {
    path: "deploy/production/rollback-configs/image-gen-7165f3bac38c-emergency-dark.toml",
    sha256: "f0253b74e85b1cefc4e99d537eafa6dfd687167010834066353c2595c94a02db",
  };
  // Copy the immutable activation records explicitly; the current manifest can
  // point at a newer runtime and no longer references its old OFF predecessor.
  for (const config of [predecessor, desiredConfig, darkConfig]) {
    const contents = fs.readFileSync(path.join(repoRoot, config.path));
    expect(createHash("sha256").update(contents).digest("hex")).toBe(config.sha256);
    fs.writeFileSync(path.join(root, config.path), contents);
  }
  fs.copyFileSync(path.join(root, desiredConfig.path), path.join(root, app.config));
  // Exercise historical artifact identity under the current desired budget
  // policy. Keep the immutable predecessor and rollback records untouched.
  const desiredPath = path.join(root, app.config);
  fs.writeFileSync(
    desiredPath,
    fs.readFileSync(desiredPath, "utf8")
      .replace('MESSENGER_GLOBAL_DAILY_SPEND_CAP_USD = "5.00"', 'MESSENGER_GLOBAL_DAILY_SPEND_CAP_USD = "0"')
      .replace('MESSENGER_GLOBAL_MONTHLY_SPEND_CAP_USD = "25.00"', 'MESSENGER_GLOBAL_MONTHLY_SPEND_CAP_USD = "0"')
      .replace('MESSENGER_USER_DAILY_SPEND_CAP_USD = "2.00"', 'MESSENGER_USER_DAILY_SPEND_CAP_USD = "0"'),
  );
  app.reviewedImage = image;
  app.reviewedArtifactKind = "runtime";
  app.reviewedSourceCommit = source;
  app.reviewedImageSchemaPhases = ["0018_credit_checkout_reservation"];
  app.reviewedSettledPredecessor = predecessor;
  app.reviewedRollbackImages = [
    image,
    ...app.reviewedRollbackImages.filter((candidate) => candidate !== image),
  ];
  app.reviewedRollbackConfigs[image] = darkConfig;
  app.reviewedRollbackArtifactKinds[image] = "runtime";
  app.reviewedRollbackSourceCommits[image] = source;
  app.reviewedRollbackImageSchemaPhases[image] = ["0018_credit_checkout_reservation"];
  app.reviewedArtifactRepositories[image] = "Dj-Shortcut/leaderbot-facebook";
  app.reviewedArtifactRepositories = Object.fromEntries(
    [...new Set([image, ...app.reviewedRollbackImages])].map((trustedImage) => {
      const repository = app.reviewedArtifactRepositories[trustedImage];
      expect(repository).toBeDefined();
      return [trustedImage, repository];
    }),
  );
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  return root;
}

function replaceFixtureText(root, relativePath, before, after) {
  const filePath = path.join(root, relativePath);
  const source = fs.readFileSync(filePath, "utf8");
  expect(source).toContain(before);
  fs.writeFileSync(filePath, source.replace(before, after));
}

function replaceLastFixtureText(root, relativePath, before, after) {
  const filePath = path.join(root, relativePath);
  const source = fs.readFileSync(filePath, "utf8");
  const index = source.lastIndexOf(before);
  expect(index).toBeGreaterThanOrEqual(0);
  fs.writeFileSync(
    filePath,
    `${source.slice(0, index)}${after}${source.slice(index + before.length)}`,
  );
}

function storageProxyLifecycleJqFilters(root) {
  const workflow = fs.readFileSync(
    path.join(root, ".github/workflows/deploy-production.yml"),
    "utf8",
  );
  const extractFilter = (stepName, nextStepName) => {
    const stepStart = workflow.indexOf(`      - name: ${stepName}\n`);
    const stepEnd = workflow.indexOf(
      `      - name: ${nextStepName}\n`,
      stepStart,
    );
    if (stepStart < 0 || stepEnd <= stepStart) {
      throw new Error(`Missing workflow step boundary for ${stepName}`);
    }
    const step = workflow.slice(stepStart, stepEnd);
    const commandCount =
      step.split("fly secrets list --app leaderbot-storage-proxy --json")
        .length - 1;
    if (commandCount !== 1) {
      throw new Error(
        `Missing exact storage-proxy secret listing in ${stepName}`,
      );
    }
    const filter = step.match(/\| jq -e '([^'\r\n]+)' \\/u)?.[1];
    if (!filter) throw new Error(`Missing lifecycle jq filter in ${stepName}`);
    return filter;
  };
  return {
    deploy: extractFilter(
      "Deploy reviewed storage-proxy config",
      "Verify deployed storage-proxy drift",
    ),
    rollback: extractFilter(
      "Restore captured storage-proxy release",
      "Verify restored storage-proxy release",
    ),
  };
}

function lifecycleJqFilterAccepts(filter, metadata) {
  try {
    execFileSync("jq", ["-e", filter], {
      input: `${JSON.stringify(metadata)}\n`,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return true;
  } catch (error) {
    if (error && typeof error === "object" && error.status === 1) return false;
    throw error;
  }
}

function stageImageGenBridge(manifest, sourceCommit = "a".repeat(40)) {
  const app = manifest.apps["image-gen"];
  const legacyImage = `registry.fly.io/${app.app}@sha256:${"a".repeat(64)}`;
  const bridgeImage = `registry.fly.io/${app.app}@sha256:${"b".repeat(64)}`;
  app.databaseSchemaTransition = {
    from: "0015_base",
    to: "0016_expand",
    state: "bridge_reviewed",
    legacyBaseImage: legacyImage,
    bridgeImage,
    bridgeSourceCommit: sourceCommit,
    bridgePredicateType:
      "https://leaderbot.live/attestations/migration-bridge/v1",
  };
  app.databaseSchemaPhase = "0015_base";
  app.deploymentEnabled = true;
  app.reviewedImage = bridgeImage;
  app.reviewedArtifactKind = "migration-bridge";
  app.reviewedSourceCommit = sourceCommit;
  app.reviewedRollbackImages = [legacyImage];
  app.reviewedRollbackConfigs = {
    [legacyImage]: {
      path: "deploy/production/rollback-configs/image-gen-28d862568aa3.toml",
      sha256:
        "c449016cd8a66ec563c71e8fbb7e6fc0a1953f5ad0a7d6c1313936aaff911b64",
    },
  };
  app.reviewedRollbackArtifactKinds = {
    [legacyImage]: "legacy-bootstrap",
  };
  app.reviewedRollbackSourceCommits = {};
  app.reviewedImageSchemaPhases = ["0015_base", "0016_expand"];
  app.reviewedRollbackImageSchemaPhases = {
    [legacyImage]: ["0015_base"],
  };
  app.reviewedArtifactRepositories = { [bridgeImage]: "Dj-Shortcut/leaderbot-facebook" };
  return { app, bridgeImage, legacyImage, sourceCommit };
}

function stageImageGenReviewedRuntime(manifest, sourceCommit = "c".repeat(40)) {
  const app = manifest.apps["image-gen"];
  const predecessor = structuredClone(app.reviewedSettledPredecessor);
  const predecessorSourceCommit =
    predecessor.image === app.reviewedImage
      ? app.reviewedSourceCommit
      : app.reviewedRollbackSourceCommits[predecessor.image];
  const {
    bridgeImage,
    legacyImage,
    sourceCommit: bridgeSourceCommit,
  } = stageImageGenBridge(manifest);
  const runtimeImage = `registry.fly.io/${app.app}@sha256:${"d".repeat(64)}`;
  const predecessorImage = predecessor.image;

  app.databaseSchemaPhase = "0016_expand";
  app.deploymentEnabled = true;
  app.reviewedImage = runtimeImage;
  app.reviewedArtifactKind = "runtime";
  app.reviewedSourceCommit = sourceCommit;
  app.reviewedSettledPredecessor = predecessor;
  app.reviewedRollbackImages = [bridgeImage, predecessorImage];
  app.reviewedRollbackConfigs = {
    [bridgeImage]: {
      path: predecessor.path,
      sha256: predecessor.sha256,
    },
    [predecessorImage]: {
      path: predecessor.path,
      sha256: predecessor.sha256,
    },
  };
  app.reviewedRollbackArtifactKinds = {
    [bridgeImage]: "migration-bridge",
    [predecessorImage]: "runtime",
  };
  app.reviewedRollbackSourceCommits = {
    [bridgeImage]: bridgeSourceCommit,
    [predecessorImage]: predecessorSourceCommit,
  };
  app.reviewedImageSchemaPhases = ["0016_expand"];
  app.reviewedRollbackImageSchemaPhases = {
    [bridgeImage]: ["0015_base", "0016_expand"],
    [predecessorImage]: ["0016_expand"],
  };
  app.databaseSchemaTransition.state = "runtime_reviewed";
  app.reviewedArtifactRepositories = Object.fromEntries(
    [runtimeImage, bridgeImage, predecessorImage].map((image) => [image, "Dj-Shortcut/leaderbot-facebook"]),
  );

  return {
    app,
    bridgeImage,
    legacyImage,
    predecessor,
    runtimeImage,
    sourceCommit,
  };
}

function stageStorageProxyRuntime(manifest, sourceCommit = "b".repeat(40)) {
  const app = manifest.apps["storage-proxy"];
  const legacyImage = app.artifactTransition.legacyImage;
  const runtimeImage = `registry.fly.io/${app.app}@sha256:${"c".repeat(64)}`;
  app.deploymentEnabled = true;
  app.reviewedImage = runtimeImage;
  app.reviewedArtifactKind = "runtime";
  app.reviewedSourceCommit = sourceCommit;
  app.reviewedRollbackImages = [legacyImage];
  app.reviewedRollbackArtifactKinds = {
    [legacyImage]: "legacy-bootstrap",
  };
  app.reviewedRollbackSourceCommits = {};
  app.artifactTransition.state = "runtime_reviewed";
  app.reviewedArtifactRepositories = { [runtimeImage]: "Dj-Shortcut/leaderbot-facebook" };
  return { app, legacyImage, runtimeImage, sourceCommit };
}

function stageSettledGatewayRebaseline(manifest) {
  const app = manifest.apps.gateway;
  const contract = app.stateRebaseline;
  const sourceCommit = "d".repeat(40);
  const rolloutImage = `registry.fly.io/${app.app}@sha256:${"e".repeat(64)}`;
  const recoveryImage = `registry.fly.io/${app.app}@sha256:${"f".repeat(64)}`;
  contract.state = "settled";
  contract.baseline.configIdentity = {
    machineConfigSha256: "1".repeat(64),
    flyConfigSha256: "2".repeat(64),
    generatedConfigSha256: "3".repeat(64),
  };
  contract.reviewedArtifact = {
    state: "reviewed",
    image: rolloutImage,
    sourceCommit,
    builderWorkflow: ".github/workflows/build-production-artifacts.yml",
    predicateType: "https://leaderbot.live/attestations/gateway-runtime/v1",
    attestationBundleSha256: "4".repeat(64),
  };
  contract.rehearsal = {
    state: "passed",
    evidenceArtifact: "gateway-state-rehearsal-123-1",
    evidenceSha256: "5".repeat(64),
    sourceVolumeId: contract.baseline.volumeId,
    mountPath: contract.baseline.mountPath,
    region: contract.baseline.region,
    encrypted: true,
    contentInspectionAllowed: false,
    checks: {
      startupPassed: true,
      tenantIsolationPassed: true,
      rollbackPassed: true,
      metadataOnlyEvidence: true,
    },
  };
  contract.recovery = {
    state: "reviewed",
    identity: "deploy-122-1",
    image: recoveryImage,
    sourceCommit: "c".repeat(40),
    configSha256: "6".repeat(64),
  };
  contract.successor = {
    state: "reviewed",
    identity: "deploy-123-1",
    image: rolloutImage,
    sourceCommit,
    configSha256: "7".repeat(64),
  };
  return contract;
}

function stageGatewayRehearsalApproved(manifest) {
  const contract = stageSettledGatewayRebaseline(manifest);
  contract.state = "rehearsal_approved";
  contract.rehearsal = {
    state: "pending",
    evidenceArtifact: null,
    evidenceSha256: null,
    sourceVolumeId: contract.baseline.volumeId,
    mountPath: contract.baseline.mountPath,
    region: contract.baseline.region,
    encrypted: true,
    contentInspectionAllowed: false,
    checks: {
      startupPassed: false,
      tenantIsolationPassed: false,
      rollbackPassed: false,
      metadataOnlyEvidence: false,
    },
  };
  contract.recovery = {
    state: "unreviewed",
    identity: null,
    image: null,
    sourceCommit: null,
    configSha256: null,
  };
  contract.successor = structuredClone(contract.recovery);
  return contract;
}

afterEach(() => {
  for (const tempDir of tempDirs.splice(0)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

function metaResponse(pageCallback, transform = (data) => data) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        data: transform([
          {
            object: "page",
            active: true,
            callback_url: pageCallback,
            fields: [
              "messages",
              "messaging_postbacks",
              "message_deliveries",
              "message_reads",
              "message_reactions",
            ],
          },
          {
            object: "whatsapp_business_account",
            active: true,
            callback_url:
              "https://leaderbot-fb-image-gen.fly.dev/webhook/whatsapp",
            fields: ["messages", "message_template_status_update"],
          },
        ]),
      };
    },
  };
}

function canonicalDeploymentRun(
  target,
  runId = "123",
  runAttempt = "2",
  overrides = {},
) {
  return {
    id: Number(runId),
    run_attempt: Number(runAttempt),
    run_number: 40,
    head_branch: "main",
    head_sha: "a".repeat(40),
    event: "workflow_dispatch",
    path: ".github/workflows/deploy-production.yml",
    display_title: `Deploy ${target} to production`,
    status: "completed",
    conclusion: "success",
    repository: { full_name: "leaderbot/repository" },
    ...overrides,
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

function textResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return body;
    },
  };
}

function storageSuccessorFixture(mutator = () => {}) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "deploy/production/apps.json"), "utf8"),
  );
  const sourceCommit = "b".repeat(40);
  const approvalCommit = "d".repeat(40);
  const { app } = stageStorageProxyRuntime(manifest, sourceCommit);
  mutator({ manifest, app, sourceCommit, approvalCommit });
  const files = new Map([
    ["deploy/production/apps.json", `${JSON.stringify(manifest, null, 2)}\n`],
    [app.config, fs.readFileSync(path.join(repoRoot, app.config), "utf8")],
    ...Object.values(app.reviewedRollbackConfigs).map((record) => [
      record.path,
      fs.readFileSync(path.join(repoRoot, record.path), "utf8"),
    ]),
  ]);
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname.endsWith("/actions/runs/200/attempts/1")) {
      return jsonResponse(
        canonicalDeploymentRun("storage-proxy", "200", "1", {
          run_number: 51,
          head_sha: approvalCommit,
        }),
      );
    }
    if (url.pathname.endsWith("/actions/runs/100/attempts/2")) {
      return jsonResponse(
        canonicalDeploymentRun("storage-proxy", "100", "2", {
          run_number: 50,
          status: "completed",
          conclusion: "failure",
          head_sha: "a".repeat(40),
        }),
      );
    }
    const contentsMarker = "/repos/leaderbot/repository/contents/";
    if (url.pathname.includes(contentsMarker)) {
      const relativePath = decodeURIComponent(
        url.pathname.slice(
          url.pathname.indexOf(contentsMarker) + contentsMarker.length,
        ),
      );
      const source = files.get(relativePath);
      return source != null && url.searchParams.get("ref") === approvalCommit
        ? textResponse(source)
        : textResponse("missing", 404);
    }
    const workflowMatch = url.pathname.match(
      /\/actions\/workflows\/([^/]+)\/runs$/,
    );
    if (workflowMatch) {
      const workflow = decodeURIComponent(workflowMatch[1]);
      const requestedSource = url.searchParams.get("head_sha");
      return jsonResponse({
        workflow_runs: [
          {
            head_sha: requestedSource,
            head_branch: "main",
            event: "push",
            status: "completed",
            conclusion: "success",
            path: `.github/workflows/${workflow}`,
          },
        ],
      });
    }
    return jsonResponse({}, 404);
  };
  return {
    manifest,
    app,
    sourceCommit,
    approvalCommit,
    files,
    calls,
    fetchImpl,
  };
}

function immutableImageRef(image) {
  const match = image.match(
    /^registry\.fly\.io\/([^@]+)@(sha256:[a-f0-9]{64})$/,
  );
  if (!match) return undefined;
  return {
    registry: "registry.fly.io",
    repository: match[1],
    digest: match[2],
  };
}

function checkedInTomlEnv(relativePath, root = repoRoot) {
  const text = fs.readFileSync(path.join(root, relativePath), "utf8");
  const envBlock =
    text.match(/^\s*\[env\]\s*$([\s\S]*?)(?=^\s*\[)/m)?.[1] ?? "";
  return Object.fromEntries(
    [
      ...envBlock.matchAll(/^\s*([A-Za-z0-9_]+)\s*=\s*["']([^"']*)["']\s*$/gm),
    ].map((match) => [match[1], match[2]]),
  );
}

function imageGenReleaseCommandMachine(
  image,
  identity,
  {
    root = repoRoot,
    configPath = "apps/image-gen/fly.toml",
    id = "a1b2c3d4e5f607",
    state = "started",
    configuredImage = image,
  } = {},
) {
  const configText = fs.readFileSync(path.join(root, configPath), "utf8");
  const releaseCommand = configText.match(
    /^\s*release_command\s*=\s*["']([^"']+)["']\s*$/m,
  )?.[1];
  if (!releaseCommand) throw new Error(`${configPath} has no release command`);
  return {
    id,
    state,
    region: "ams",
    image_ref: immutableImageRef(image),
    config: {
      image: configuredImage,
      init: { cmd: releaseCommand.split(" ") },
      env: {
        ...checkedInTomlEnv(configPath, root),
        FLY_PROCESS_GROUP: "fly_app_release_command",
        LEADERBOT_DEPLOYMENT_IDENTITY: identity,
        PRIMARY_REGION: "ams",
        RELEASE_COMMAND: "1",
      },
      guest: { cpu_kind: "shared", cpus: 1, memory_mb: 256 },
      metadata: {
        fly_flyctl_version: "0.4.85",
        fly_platform_version: "v2",
        fly_process_group: "fly_app_release_command",
        fly_release_id: "release_123",
        fly_release_version: "42",
      },
      auto_destroy: true,
      restart: { policy: "no" },
      dns: { skip_registration: true },
      checks: [],
      files: [],
      mounts: [],
      services: [],
      statics: [],
      stop_config: { signal: "SIGTERM", timeout: 300_000_000_000 },
    },
  };
}

function addReleaseCommandToCapturedImageConfig(root, manifest, image) {
  const record = manifest.apps["image-gen"].reviewedRollbackConfigs[image];
  const destination = path.join(root, record.path);
  const config = fs.readFileSync(path.join(root, "apps/image-gen/fly.toml"));
  fs.writeFileSync(destination, config);
  record.sha256 = createHash("sha256").update(config).digest("hex");
  return record.path;
}

function httpMachineService({
  port,
  autoStop,
  gracePeriod,
  readiness = false,
}) {
  return {
    protocol: "tcp",
    internal_port: port,
    autostop: autoStop,
    autostart: true,
    min_machines_running: 1,
    ports: [
      { port: 80, handlers: ["http"], force_https: true },
      { port: 443, handlers: ["http", "tls"] },
    ],
    checks: [
      {
        type: "http",
        interval: "15s",
        timeout: "5s",
        grace_period: gracePeriod,
        method: "GET",
        path: "/healthz",
      },
      ...(readiness
        ? [
            {
              type: "http",
              interval: "15s",
              timeout: "5s",
              grace_period: "45s",
              method: "GET",
              path: "/readyz",
            },
          ]
        : []),
    ],
  };
}

function imageGenMachineConfig(
  image,
  processGroup,
  {
    root = repoRoot,
    configPath = "apps/image-gen/fly.toml",
    identity = "none",
    releaseVersion = "42",
  } = {},
) {
  const command =
    processGroup === "app"
      ? [
          "env",
          "MESSENGER_GENERATION_QUEUE_ENABLED=1",
          "MESSENGER_GENERATION_INLINE_FALLBACK=0",
          "node",
          "dist/index.cjs",
        ]
      : [
          "env",
          "MESSENGER_GENERATION_QUEUE_ENABLED=1",
          "MESSENGER_GENERATION_WORKER_ONLY=1",
          "node",
          "dist/index.cjs",
        ];
  return {
    image,
    init: { cmd: command },
    env: {
      ...checkedInTomlEnv(configPath, root),
      ...(identity === "none"
        ? {}
        : { LEADERBOT_DEPLOYMENT_IDENTITY: identity }),
      FLY_PROCESS_GROUP: processGroup,
      PRIMARY_REGION: "ams",
    },
    guest: { cpu_kind: "shared", cpus: 1, memory_mb: 256 },
    metadata: {
      fly_platform_version: "v2",
      fly_process_group: processGroup,
      fly_release_version: releaseVersion,
    },
    mounts: [],
    services:
      processGroup === "app"
        ? [
            httpMachineService({
              port: 8080,
              autoStop: "off",
              gracePeriod: "10s",
              readiness: true,
            }),
          ]
        : [],
    stop_config: { signal: "SIGTERM", timeout: "5m" },
  };
}

function imageGenRollbackMachineConfig(image, processGroup) {
  const config = imageGenMachineConfig(image, processGroup);
  config.env = {
    ...checkedInTomlEnv(
      "deploy/production/rollback-configs/image-gen-28d862568aa3.toml",
    ),
    FLY_PROCESS_GROUP: processGroup,
    PRIMARY_REGION: "ams",
  };
  if (processGroup === "app") {
    config.services[0].checks = config.services[0].checks.filter(
      (check) => check.path === "/healthz",
    );
  }
  delete config.stop_config;
  return config;
}

function storageProxyMachineConfig(image) {
  return {
    image,
    init: { cmd: ["node", "dist/index.cjs"] },
    env: {
      STORAGE_OPERATION_TIMEOUT_MS: "60000",
      STORAGE_ALLOW_LEGACY_BEARER_AUTH: "true",
      STORAGE_ALLOW_LEGACY_KEYS: "true",
      STORAGE_TRUST_FLY_CLIENT_IP: "true",
      FLY_PROCESS_GROUP: "app",
      PRIMARY_REGION: "ams",
    },
    guest: { cpu_kind: "shared", cpus: 1, memory_mb: 256 },
    metadata: {
      fly_platform_version: "v2",
      fly_process_group: "app",
      fly_release_version: "42",
    },
    mounts: [],
    services: [
      httpMachineService({ port: 8787, autoStop: "stop", gracePeriod: "60s" }),
    ],
  };
}

function storageProxyRollbackMachineConfig(image) {
  const config = storageProxyMachineConfig(image);
  config.init = {};
  config.env = { FLY_PROCESS_GROUP: "app", PRIMARY_REGION: "ams" };
  config.services[0].checks = [];
  return config;
}

function imageGenFlyState(image) {
  return (args) => {
    const command = args.slice(0, 2).join(" ");
    if (command === "config show") {
      return JSON.stringify({
        app: "leaderbot-fb-image-gen",
        env: {},
        processes: {},
        http_service: { processes: ["app"], checks: [{ path: "/healthz" }] },
      });
    }
    if (command === "machine list") {
      return JSON.stringify([
        {
          id: "10000000000001",
          state: "started",
          region: "ams",
          image_ref: immutableImageRef(image),
          config: imageGenMachineConfig(image, "app"),
        },
        {
          id: "10000000000002",
          state: "started",
          region: "ams",
          image_ref: immutableImageRef(image),
          config: imageGenMachineConfig(image, "app"),
        },
        {
          id: "10000000000003",
          state: "started",
          region: "ams",
          image_ref: immutableImageRef(image),
          config: imageGenMachineConfig(image, "worker"),
        },
        {
          id: "10000000000004",
          state: "started",
          region: "ams",
          image_ref: immutableImageRef(image),
          config: imageGenMachineConfig(image, "worker"),
        },
      ]);
    }
    if (command === "scale show") {
      return JSON.stringify([
        { Process: "app", Count: 2, CPUKind: "shared", CPUs: 1, Memory: 256 },
        {
          Process: "worker",
          Count: 2,
          CPUKind: "shared",
          CPUs: 1,
          Memory: 256,
        },
      ]);
    }
    if (command === "releases --app") {
      return JSON.stringify([
        {
          Version: 42,
          Status: "complete",
          InProgress: false,
          ImageRef: image,
        },
      ]);
    }
    throw new Error(`Unexpected fly command: ${args.join(" ")}`);
  };
}

function imageGenSettledFlyState(image, identity, root, configPath, count = 2) {
  const live = imageGenLiveConfig(identity, { root, configPath });
  const machines = [
    ["10000000000001", "app"],
    ["10000000000002", "app"],
    ["10000000000003", "worker"],
    ["10000000000004", "worker"],
  ].filter(([, group], index) => index % 2 < count).map(([id, processGroup]) => ({
    id,
    state: "started",
    region: "ams",
    image_ref: immutableImageRef(image),
    config: imageGenMachineConfig(image, processGroup, {
      root,
      configPath,
      identity,
    }),
  }));
  const scale = [
    { Process: "app", Count: count, CPUKind: "shared", CPUs: 1, Memory: 256 },
    {
      Process: "worker",
      Count: count,
      CPUKind: "shared",
      CPUs: 1,
      Memory: 256,
    },
  ];
  return (args) => {
    const command = args.slice(0, 2).join(" ");
    if (command === "config show") return JSON.stringify(live);
    if (command === "machine list") return JSON.stringify(machines);
    if (command === "scale show") return JSON.stringify(scale);
    if (command === "releases --app") {
      return JSON.stringify([
        {
          Version: 42,
          Status: "complete",
          InProgress: false,
          ImageRef: image,
        },
      ]);
    }
    throw new Error(`Unexpected fly command: ${args.join(" ")}`);
  };
}

function imageGenLegacyBootstrapFlyState(image, mutate = () => {}) {
  const live = imageGenLiveConfig("none", { rollback: true });
  live.http_service.auto_stop_machines = false;
  const machines = [
    {
      id: "20000000000001",
      state: "started",
      region: "ams",
      image_ref: immutableImageRef(image),
      config: imageGenRollbackMachineConfig(image, "app"),
    },
    {
      id: "20000000000002",
      state: "started",
      region: "fra",
      image_ref: immutableImageRef(image),
      config: imageGenRollbackMachineConfig(image, "app"),
    },
    {
      id: "20000000000003",
      state: "started",
      region: "ams",
      image_ref: immutableImageRef(image),
      config: imageGenRollbackMachineConfig(image, "worker"),
    },
    {
      id: "20000000000004",
      state: "stopped",
      region: "ams",
      image_ref: immutableImageRef(image),
      config: {
        ...imageGenRollbackMachineConfig(image, "worker"),
        standbys: ["20000000000003"],
      },
    },
  ];
  for (const machine of machines) {
    machine.config.metadata.fly_builder_id = "a".repeat(14);
    machine.config.env.MESSENGER_GLOBAL_MONTHLY_SPEND_CAP_USD = "50.00";
    machine.config.env.OPENAI_IMAGE_ESTIMATED_COST_USD = "0.30";
  }
  const scale = [
    { Process: "app", Count: 2, CPUKind: "shared", CPUs: 1, Memory: 256 },
    {
      Process: "worker",
      Count: 2,
      CPUKind: "shared",
      CPUs: 1,
      Memory: 256,
    },
  ];
  mutate({ live, machines, scale });
  return (args) => {
    const command = args.slice(0, 2).join(" ");
    if (command === "config show") return JSON.stringify(live);
    if (command === "machine list") return JSON.stringify(machines);
    if (command === "scale show") return JSON.stringify(scale);
    if (command === "releases --app") {
      return JSON.stringify([
        {
          Version: 42,
          Status: "complete",
          InProgress: false,
          ImageRef: image,
        },
      ]);
    }
    throw new Error(`Unexpected fly command: ${args.join(" ")}`);
  };
}

function imageGenLiveConfig(
  identity,
  { rollback = false, root = repoRoot, configPath: requestedConfigPath } = {},
) {
  const configPath =
    requestedConfigPath ??
    (rollback
      ? "deploy/production/rollback-configs/image-gen-28d862568aa3.toml"
      : "apps/image-gen/fly.toml");
  const env = checkedInTomlEnv(configPath, root);
  if (identity !== "none") env.LEADERBOT_DEPLOYMENT_IDENTITY = identity;
  return {
    app: "leaderbot-fb-image-gen",
    primary_region: "ams",
    ...(rollback ? {} : { kill_signal: "SIGTERM", kill_timeout: 300 }),
    build: { dockerfile: "Dockerfile" },
    deploy: {
      strategy: "rolling",
      ...(rollback
        ? {}
        : {
            release_command:
              "timeout -k 30s 8m env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-artifact node dist/migrate-production.cjs",
            release_command_timeout: "10m",
          }),
    },
    env,
    processes: {
      app: "env MESSENGER_GENERATION_QUEUE_ENABLED=1 MESSENGER_GENERATION_INLINE_FALLBACK=0 node dist/index.cjs",
      worker:
        "env MESSENGER_GENERATION_QUEUE_ENABLED=1 MESSENGER_GENERATION_WORKER_ONLY=1 node dist/index.cjs",
    },
    http_service: {
      internal_port: 8080,
      force_https: true,
      auto_stop_machines: rollback ? "off" : false,
      auto_start_machines: true,
      min_machines_running: 1,
      processes: ["app"],
      checks: [
        {
          interval: "15s",
          timeout: "5s",
          grace_period: "10s",
          method: "GET",
          path: "/healthz",
        },
        ...(rollback
          ? []
          : [
              {
                interval: "15s",
                timeout: "5s",
                grace_period: "45s",
                method: "GET",
                path: "/readyz",
              },
            ]),
      ],
    },
  };
}

function storageProxyFlyState(image) {
  return (args) => {
    const command = args.slice(0, 2).join(" ");
    if (command === "config show") {
      return JSON.stringify({
        app: "leaderbot-storage-proxy",
        primary_region: "ams",
        env: {
          STORAGE_OPERATION_TIMEOUT_MS: "60000",
          STORAGE_ALLOW_LEGACY_BEARER_AUTH: "true",
          STORAGE_ALLOW_LEGACY_KEYS: "true",
          STORAGE_TRUST_FLY_CLIENT_IP: "true",
        },
        processes: { app: "node dist/index.cjs" },
        http_service: {
          internal_port: 8787,
          force_https: true,
          auto_stop_machines: "stop",
          auto_start_machines: true,
          min_machines_running: 1,
          processes: ["app"],
          checks: [
            {
              interval: "15s",
              timeout: "5s",
              grace_period: "60s",
              method: "GET",
              path: "/healthz",
            },
          ],
        },
      });
    }
    if (command === "machine list") {
      return JSON.stringify([
        {
          id: "30000000000001",
          state: "started",
          region: "ams",
          image_ref: immutableImageRef(image),
          config: {
            ...storageProxyMachineConfig(image),
            metadata: {
              ...storageProxyMachineConfig(image).metadata,
              fly_flyctl_version: "0.4.85",
            },
          },
        },
      ]);
    }
    if (command === "scale show") {
      return JSON.stringify([
        { Process: "app", Count: 1, CPUKind: "shared", CPUs: 1, Memory: 256 },
      ]);
    }
    if (command === "releases --app") {
      return JSON.stringify([
        {
          Version: 42,
          Status: "complete",
          InProgress: false,
          ImageRef: image,
        },
      ]);
    }
    throw new Error(`Unexpected fly command: ${args.join(" ")}`);
  };
}

function storageProxyLegacyBootstrapFlyState(image, mutate = () => {}) {
  const live = {
    app: "leaderbot-storage-proxy",
    primary_region: "ams",
    http_service: {
      internal_port: 8787,
      force_https: true,
      auto_stop_machines: true,
      auto_start_machines: true,
      min_machines_running: 1,
    },
  };
  const machines = [
    {
      id: "30000000000002",
      state: "started",
      region: "ams",
      image_ref: immutableImageRef(image),
      config: {
        ...storageProxyRollbackMachineConfig(image),
        metadata: {
          fly_builder_id: "a".repeat(14),
          fly_flyctl_version: "2026.8.27-dev.1787839287",
          fly_platform_version: "v2",
          fly_process_group: "app",
          fly_release_id: "legacy-release",
          fly_release_version: "23",
        },
      },
    },
  ];
  const scale = [
    { Process: "app", Count: 1, CPUKind: "shared", CPUs: 1, Memory: 256 },
  ];
  mutate({ live, machines, scale });
  return (args) => {
    const command = args.slice(0, 2).join(" ");
    if (command === "config show") return JSON.stringify(live);
    if (command === "machine list") return JSON.stringify(machines);
    if (command === "scale show") return JSON.stringify(scale);
    if (command === "releases --app") {
      return JSON.stringify([
        {
          Version: 23,
          Status: "complete",
          InProgress: false,
          ImageRef: image,
        },
      ]);
    }
    throw new Error(`Unexpected fly command: ${args.join(" ")}`);
  };
}

it("rejects a stale or premature consent window before the protected image update", () => {
  const image = "registry.fly.io/leaderbot-fb-image-gen@sha256:c5219ed243a5b3e412adee0929726334ad56d0aac345c6b61d360298d955a729";
  const start = Date.parse("2026-12-04T02:56:13.509Z"), end = Date.parse("2026-12-04T03:54:13.509Z");
  for (const now of [start, end - 1]) expect(() => verifyPageAuditRolloutWindow(image, { now })).not.toThrow();
  for (const now of [start - 1, end, Number.NaN]) expect(() => verifyPageAuditRolloutWindow(image, { now })).toThrow();
  expect(() => verifyPageAuditRolloutWindow("unreviewed", { now: start })).toThrow();
});
it("calls Fly only before the reviewed window ends and preserves its exit status", () => {
  const rootDir = createRepositoryFixture({ boundedTest: true });
  const manifest = JSON.parse(
    fs.readFileSync(path.join(rootDir, "deploy/production/apps.json"), "utf8"),
  );
  const app = manifest.apps["image-gen"];
  const image = app.reviewedImage;
  const config = fs.readFileSync(path.join(rootDir, app.config), "utf8");
  const end = Date.parse(/^\s*LEADERBOT_PAGE_AUTH_END_UTC = "([^"]+)"$/m.exec(config)[1]);
  const calls = [];
  const run = (...args) => {
    calls.push(args);
    return { status: 17 };
  };
  const flags = ["--remote-only", "--yes", "--image-label", "fixture-review"];
  let rejections = 0;
  const options = { rootDir, image, run, onWindowRejected: () => { rejections++; } };
  const ready = deployReviewedImageGen(flags, { ...options, now: () => end - 1 });
  expect(ready).toBe(17);
  expect(rejections).toBe(0);
  expect(calls).toEqual([[
    "fly",
    ["deploy", "--config", "fly.toml", "--strategy", "rolling", "--image", image, ...flags],
    { cwd: path.join(rootDir, "apps/image-gen"), stdio: "inherit" },
  ]]);

  calls.length = 0;
  expect(() => deployReviewedImageGen(flags, { ...options, now: () => end }))
    .toThrow("currently open UTC window");
  expect(calls).toEqual([]);
  expect(rejections).toBe(1);
});

it("runs the actual recovery step through npm after expiry only for the hash-bound predecessor capture", () => {
  const rootDir = createRepositoryFixture({ boundedTest: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, "deploy/production/apps.json"), "utf8"));
  const app = manifest.apps["image-gen"];
  const predecessor = app.reviewedSettledPredecessor;
  const afterWindow = Date.UTC(2100, 0, 1);
  expect(() => verifyPageAuditRolloutWindow(app.reviewedImage, { rootDir, now: afterWindow })).toThrow();
  const reviewed = getReviewedRestoreConfig("image-gen", predecessor.image, predecessor.identity, rootDir);
  const release = path.join(rootDir, "leaderbot-release");
  fs.mkdirSync(release);
  const capture = path.join(release, "before.fly.toml");
  const identity = path.join(release, "rollback-identity.txt");
  fs.copyFileSync(path.join(rootDir, reviewed), capture);
  fs.writeFileSync(identity, predecessor.identity);
  fs.writeFileSync(path.join(release, "rollback-image.txt"), predecessor.image);

  const workflow = fs.readFileSync(path.join(rootDir, ".github/workflows/deploy-production.yml"), "utf8");
  const restore = workflow.split("      - name: Restore captured image-gen release\n")[1]
    .split("\n      - name:")[0].split("        run: |\n")[1].replace(/^          /gm, "");
  expect(restore).toContain("npm run deploy:image-gen -- --remote-only --yes");
  const bin = path.join(rootDir, "bin");
  fs.mkdirSync(bin);
  const log = path.join(rootDir, "fly-calls.jsonl");
  const fakeFly = path.join(bin, "fly");
  fs.writeFileSync(fakeFly, `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const call = { cwd: process.cwd(), args: process.argv.slice(2) };
appendFileSync(process.env.TEST_FLY_CALLS, JSON.stringify(call) + "\\n");
`, { mode: 0o755 });
  fs.symlinkSync(fakeFly, path.join(bin, "flyctl"));
  const clock = path.join(bin, "clock.cjs");
  fs.writeFileSync(clock, `Date.now = () => ${afterWindow};\n`);
  const runRestore = () => {
    fs.writeFileSync(log, "");
    const result = spawnSync("bash", ["-euo", "pipefail", "-c", restore], {
      cwd: rootDir, encoding: "utf8", env: {
        PATH: `${bin}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--require=${JSON.stringify(clock)}`,
        REQUESTED_IMAGE: app.reviewedImage, TEST_FLY_CALLS: log, RUNNER_TEMP: rootDir,
        GITHUB_RUN_ID: "1", GITHUB_RUN_ATTEMPT: "1", npm_config_offline: "true", npm_config_cache: path.join(rootDir, "npm-cache"),
      },
    });
    const deploys = fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line))
      .filter(call => call.args[0] === "deploy");
    return { status: result.status, deploys };
  };
  const restored = runRestore();
  expect(restored.status).toBe(0);
  expect(restored.deploys).toEqual([{
    cwd: fs.realpathSync(path.join(rootDir, "apps/image-gen")),
    args: ["deploy", "--config", "fly.toml", "--strategy", "rolling", "--image", predecessor.image,
      "--remote-only", "--yes", "--config", capture, "--image-label", "rollback-1-1",
      "--env", `LEADERBOT_DEPLOYMENT_IDENTITY=${predecessor.identity}`],
  }]);
  fs.appendFileSync(capture, "\n");
  const tampered = runRestore();
  expect(tampered.status).not.toBe(0);
  expect(tampered.deploys).toEqual([]);
  fs.copyFileSync(path.join(rootDir, reviewed), capture);
  fs.writeFileSync(identity, "deploy-999-1");
  const wrongIdentity = runRestore();
  expect(wrongIdentity.status).not.toBe(0);
  expect(wrongIdentity.deploys).toEqual([]);
}, 30_000);

describe("production deployment contract", () => {
  it("checks the parsed Fly API hostname instead of URL substrings", () => {
    expect(
      referencesForbiddenFlyApiUrl(
        "curl https://api.fly.io/app/flyctl_releases/v0.4.85/flyctl.tar.gz",
      ),
    ).toBe(true);
    expect(
      referencesForbiddenFlyApiUrl(
        "curl https://API.FLY.IO./app/flyctl_releases/v0.4.85/flyctl.tar.gz",
      ),
    ).toBe(true);

    for (const deceptiveUrl of [
      "https://example.invalid/api.fly.io/flyctl.tar.gz",
      "https://example.invalid/?host=api.fly.io",
      "https://api.fly.io@evil.example/flyctl.tar.gz",
      "https://api.fly.io.evil.example/flyctl.tar.gz",
      "https://evil-api.fly.io/flyctl.tar.gz",
    ]) {
      expect(referencesForbiddenFlyApiUrl(`curl ${deceptiveUrl}`)).toBe(false);
    }
  });

  it("accepts the checked-in production configs", () => {
    expect(validateProductionRepository(repoRoot)).toEqual({
      apps: 3,
      callbacks: 2,
    });
  });

  it("pins the reviewed runtime with its exact photo-enabled predecessor and dark emergency rollback", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const app = manifest.apps["image-gen"];
    const olderRollbackImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:c04c742f56de06cddb72907ca0bdc989200babd0ea7dcb73b318bf96a327b548";
    const earlierPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:b1f3996faff2406eba3383465974895dc2dcbacd6432f5ab1591cb1e76be4bdf";
    const previousPaymentPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:4b211aa3d68a7599bd3f18f4d166b9223f442332ff02528a99daa180b7d9afbd";
    const previousSchedulerPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:e0b82c21ceca12130a892afd01b90cf83fcb3b7a42a2721a9c424a76f1d6f1cf";
    const previousOwnerTestPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:532e974166413faf86917800bbd83831d031ee23c71542bb24d411c5f9e9ea93";
    const settledPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:10a7607a671d564d3e56100a8e2a3d28936621f3ffd4788c0547ec32c866502a";
    const previousPhotoPredecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:a1f5a73069d1e7429d8b9373ec025a0bad9a3ee0d48aa76aebe391e3f4d4a22c";
    const predecessorImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:7165f3bac38c168f3b5d85e3153f7371388eeef7b5477c06f8eff63d9602cb8d";
    const emergencyRollbackImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:f2fa9d60e1fca02c09cb2764981a7134e908f2e33f127eb0e54e77030b4a7a4b";

    expect(app.databaseSchemaPhase).toBe("0018_credit_checkout_reservation");
    expect(app.databaseSchemaTransition).toMatchObject({
      from: "0016_expand",
      to: "0018_credit_checkout_reservation",
      state: "complete",
      bridgeImage:
        "registry.fly.io/leaderbot-fb-image-gen@sha256:a37632c86a72a87cd94f5c030c8b88be330420289c553f4570e234c85df233b8",
      bridgeSourceCommit: "f26d80e1eb47361541b9812a1c0d47477afac535",
    });
    expect(app.deploymentEnabled).toBe(true);
    expect(app.reviewedArtifactKind).toBe("runtime");
    expect(app.reviewedImage).toBe(
      "registry.fly.io/leaderbot-fb-image-gen@sha256:c5219ed243a5b3e412adee0929726334ad56d0aac345c6b61d360298d955a729",
    );
    expect(app.reviewedSourceCommit).toBe(
      "d8d6f129f6e1132cdc5988f36f27b24746b183f4",
    );
    expect(app.reviewedOwnerPhotoPilotMaterials).toBeUndefined();
    expect(app.reviewedPageAuditMaterials).toEqual({
      [app.reviewedImage]: {
        baseImage: settledPredecessorImage,
        baseCommit: "3512e522aacdc5643b1c2824aaa91181bb386fe9",
        baseTree: "0c9e1ee5c976acd1e90b2d6e93f7e923582984af",
        candidateTree: "a6825d2a914e34119cb23de32a355ad812372d54",
        v2Repository: "Dj-Shortcut/leaderbot-v2",
        v2Commit: "ca20322a1105b570eaacc7aecb7e4d35241fff8c",
        dependenciesPatchSha256: "15aea89435f74bbfb882d3e5c5c86b5ed5493664423239afb1b78a3a2e1626ec",
        entryPatchSha256: "55645190b8695eb9ba4d25b3951d95add6ba90113068687c21a42851f252202c",
        clockTestBlob: "ed254a89f94a90bb0f0138f0f8931b59435f7bbe",
        ffmpegVersion: "8.1.4-r0",
        sourceInputImage: "registry.fly.io/leaderbot-fb-image-gen@sha256:da0a4b7a0a1a6d6ca717c3e9dc97c46683fab4e3c17d1a05a1f23bf666dfbaec",
        sourceArchiveSha256: "4aa906594fcee91f5e2e8d18c1aa95667ea10a48e79260e18f2380c29b01f13b",
        sourceArchiveBytes: 194560,
        sourceWorkflowRun: 47161527412,
      },
    });
    expect(app.reviewedImageSchemaPhases).toEqual([
      "0018_credit_checkout_reservation",
    ]);
    expect(app.databaseSchemaTransition.runtimePrincipalSha256).toBe(
      "972e89225a2d25540d6abfa7bb4e75303f6a94b2f80b4ec26152a95b9b44eeb9",
    );
    expect(app.reviewedRollbackImages).toEqual([
      settledPredecessorImage,
      previousPhotoPredecessorImage,
      predecessorImage,
      previousOwnerTestPredecessorImage,
      previousSchedulerPredecessorImage,
      previousPaymentPredecessorImage,
      earlierPredecessorImage,
      olderRollbackImage,
      emergencyRollbackImage,
    ]);
    expect(app.reviewedRollbackArtifactKinds).toEqual({
      [settledPredecessorImage]: "runtime",
      [previousPhotoPredecessorImage]: "runtime",
      [predecessorImage]: "runtime",
      [previousOwnerTestPredecessorImage]: "runtime",
      [previousSchedulerPredecessorImage]: "runtime",
      [previousPaymentPredecessorImage]: "runtime",
      [earlierPredecessorImage]: "runtime",
      [olderRollbackImage]: "runtime",
      [emergencyRollbackImage]: "runtime",
    });
    expect(app.reviewedRollbackSourceCommits).toEqual({
      [settledPredecessorImage]: "3512e522aacdc5643b1c2824aaa91181bb386fe9",
      [previousPhotoPredecessorImage]: "bd67c6f502cda26a16f2282fbe479afeb2a4fcbc",
      [predecessorImage]: "2bebfabd7e005e7dcb87c9a46cf3611c2b2a3dee",
      [previousOwnerTestPredecessorImage]:
        "199a04e3def04a54b0f3cf6c0397da1184fa9694",
      [previousSchedulerPredecessorImage]:
        "f139c0c688369b605528975481eb2f0fa4626417",
      [previousPaymentPredecessorImage]:
        "afb6c8cd48e7e795ee05eba0283d2ba165d15881",
      [earlierPredecessorImage]: "df8d5d840272e05934916797cf84e802b0fdae42",
      [olderRollbackImage]: "ba1720e6a48a3784b800f610fb7f8dad9859945a",
      [emergencyRollbackImage]: "b9caea7951b44d1f97bbd1bc742c25aca68264e9",
    });
    expect(app.reviewedRollbackImageSchemaPhases).toEqual({
      [settledPredecessorImage]: ["0018_credit_checkout_reservation"],
      [previousPhotoPredecessorImage]: ["0018_credit_checkout_reservation"],
      [predecessorImage]: ["0018_credit_checkout_reservation"],
      [previousOwnerTestPredecessorImage]: ["0018_credit_checkout_reservation"],
      [previousSchedulerPredecessorImage]: ["0018_credit_checkout_reservation"],
      [previousPaymentPredecessorImage]: ["0018_credit_checkout_reservation"],
      [earlierPredecessorImage]: ["0018_credit_checkout_reservation"],
      [olderRollbackImage]: ["0018_credit_checkout_reservation"],
      [emergencyRollbackImage]: ["0018_credit_checkout_reservation"],
    });
    expect(app.reviewedSettledPredecessor).toEqual({
      identity: "deploy-35133964382-1",
      image: settledPredecessorImage,
      path: "deploy/production/rollback-configs/image-gen-10a7607a671d-deploy-35133964382-1.toml",
      sha256:
        "8a390649fa99027b8c9e2c071205d819b77a5578d67885e4994a98541db04bc1",
    });
    expect(app.reviewedRollbackConfigs[settledPredecessorImage]).toEqual({
      path: "deploy/production/rollback-configs/image-gen-10a7607a671d-emergency-dark.toml",
      sha256: "b91ea604f11b97357614aad801d2da7be10a0800041facd4627994224a3598f5",
    });
    expect(app.reviewedRollbackConfigs[previousPhotoPredecessorImage]).toEqual({
      path: "deploy/production/rollback-configs/image-gen-a1f5a73069d1-emergency-dark.toml",
      sha256: "2b55bf77e2f30084da1c6d7e6a20afead565e7a57ff331cb7098f6b03b913c6b",
    });
    expect(app.reviewedRollbackConfigs[predecessorImage]).toEqual({
      path: "deploy/production/rollback-configs/image-gen-7165f3bac38c-emergency-dark.toml",
      sha256:
        "f0253b74e85b1cefc4e99d537eafa6dfd687167010834066353c2595c94a02db",
    });
    expect(
      app.reviewedRollbackConfigs[previousOwnerTestPredecessorImage],
    ).toEqual({
      path: "deploy/production/rollback-configs/image-gen-532e97416641-emergency-dark.toml",
      sha256:
        "f0253b74e85b1cefc4e99d537eafa6dfd687167010834066353c2595c94a02db",
    });
    expect(
      app.reviewedRollbackConfigs[previousSchedulerPredecessorImage],
    ).toEqual({
      path: "deploy/production/rollback-configs/image-gen-e0b82c21ceca-emergency-dark.toml",
      sha256:
        "f0253b74e85b1cefc4e99d537eafa6dfd687167010834066353c2595c94a02db",
    });
    expect(
      app.reviewedRollbackConfigs[previousPaymentPredecessorImage],
    ).toEqual({
      path: "deploy/production/rollback-configs/image-gen-4b211aa3d68a-emergency-dark.toml",
      sha256:
        "f0253b74e85b1cefc4e99d537eafa6dfd687167010834066353c2595c94a02db",
    });
    expect(app.reviewedArtifactRepositories).toEqual({
      [settledPredecessorImage]: "Dj-Shortcut/leaderbot-facebook",
      [app.reviewedImage]: "Dj-Shortcut/leaderbot-facebook",
      [previousPhotoPredecessorImage]: "Dj-Shortcut/leaderbot-facebook",
      [predecessorImage]: "Dj-Shortcut/leaderbot-facebook",
      [previousOwnerTestPredecessorImage]: "Dj-Shortcut/leaderbot-facebook",
      [previousSchedulerPredecessorImage]: "Dj-Shortcut/openclaw-facebook",
      [previousPaymentPredecessorImage]: "Dj-Shortcut/openclaw-facebook",
      [earlierPredecessorImage]: "Dj-Shortcut/openclaw-facebook",
      [olderRollbackImage]: "Dj-Shortcut/openclaw-facebook",
      [emergencyRollbackImage]: "Dj-Shortcut/openclaw-facebook",
    });
  });

  it("keeps runtime-principal staging manual, exact, and non-deploying", () => {
    const workflow = fs.readFileSync(
      path.join(
        repoRoot,
        ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      ),
      "utf8",
    );

    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain('test "$GITHUB_REF" = "refs/heads/main"');
    expect(workflow).toContain("environment: production");
    expect(workflow).toContain("runtime_principal_pending");
    expect(workflow).toContain("0018_credit_checkout_reservation");
    expect(workflow).toContain("IMAGE_GEN_DATABASE_PROVISIONER_URL");
    expect(workflow).not.toContain("IMAGE_GEN_DATABASE_MIGRATION_URL");
    expect(workflow).not.toContain(
      "IMAGE_GEN_DATABASE_RUNTIME_PROVISIONER_URL",
    );
    expect(workflow).toContain("productionRuntimeWritableTableNames");
    expect(workflow).toContain("creditWalletRoutineNames");
    expect(workflow).toContain(
      'runtime_verification_url="mysql://${runtime_principal}:${runtime_password}@127.0.0.1:13306/${RUNTIME_PRINCIPAL_DATABASE_NAME}"',
    );
    expect(workflow).toContain(
      'runtime_database_url="mysql://${runtime_principal}:${runtime_password}@${RUNTIME_PRINCIPAL_DATABASE_MACHINE_ID}.vm.${RUNTIME_PRINCIPAL_DATABASE_APP}.internal:3306/${RUNTIME_PRINCIPAL_DATABASE_NAME}"',
    );
    expect(workflow).toContain(
      'RUNTIME_DATABASE_URL="$runtime_verification_url"',
    );
    expect(workflow).toContain(
      'flyctl secrets set --stage "DATABASE_URL=$runtime_database_url" --app leaderbot-fb-image-gen',
    );
    expect(workflow).toContain(
      '--verify-reviewed-ci image-gen "$reviewed_image"',
    );
    expect(workflow).toContain(
      'test "$actual_source_commit" = "$RUNTIME_PRINCIPAL_ARTIFACT_SOURCE_COMMIT"',
    );
    expect(workflow).toContain(
      '--source-digest "$RUNTIME_PRINCIPAL_ARTIFACT_SOURCE_COMMIT"',
    );
    expect(workflow).not.toContain("flyctl deploy");
    expect(workflow).not.toContain("fly deploy");
  });

  it("rejects reuse of the migration credential for runtime-principal staging", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      "secrets.IMAGE_GEN_DATABASE_PROVISIONER_URL",
      "secrets.IMAGE_GEN_DATABASE_MIGRATION_URL",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml must never use the migration principal as a provisioner",
    );
  });

  it("keeps the reviewed runtime artifact source distinct from its later manifest-review commit", () => {
    const workflow = fs.readFileSync(
      path.join(
        repoRoot,
        ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      ),
      "utf8",
    );

    expect(workflow).toContain(
      'reviewed_source_commit="$(node scripts/validate-production-deployment.mjs --reviewed-source-commit image-gen "$reviewed_image")"',
    );
    expect(workflow).toContain('--arg manifestSourceCommit "$GITHUB_SHA"');
    expect(workflow).toContain(
      '--arg artifactSourceCommit "$RUNTIME_PRINCIPAL_ARTIFACT_SOURCE_COMMIT"',
    );
    expect(workflow).toContain(
      "artifact:{image:$artifactImage,sourceCommit:$artifactSourceCommit}",
    );
    expect(workflow).not.toContain(
      'reviewedSourceCommit\' deploy/production/apps.json)" = "$GITHUB_SHA"',
    );
  });

  it("rejects a staged runtime whose image label is checked against the manifest commit instead of the reviewed artifact source", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      'test "$actual_source_commit" = "$RUNTIME_PRINCIPAL_ARTIFACT_SOURCE_COMMIT"',
      'test "$actual_source_commit" = "$GITHUB_SHA"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind the staged runtime to its exact reviewed artifact source",
    );
  });

  it("never stages the tunnel-local runtime principal URL", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      'runtime_database_url="mysql://${runtime_principal}:${runtime_password}@${RUNTIME_PRINCIPAL_DATABASE_MACHINE_ID}.vm.${RUNTIME_PRINCIPAL_DATABASE_APP}.internal:3306/${RUNTIME_PRINCIPAL_DATABASE_NAME}"',
      'runtime_database_url="mysql://${runtime_principal}:${runtime_password}@127.0.0.1:13306/${RUNTIME_PRINCIPAL_DATABASE_NAME}"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must stage the Fly-reachable private database URL",
    );
  });

  it("requires the reviewed trigger probe to run through runtime_verification_url before staging", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      'DATABASE_URL="$runtime_verification_url" \\\n            MOLLIE_MODE=test',
      'DATABASE_URL="$runtime_database_url" \\\n            MOLLIE_MODE=test',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run the trigger probe through the tunnel-local replacement principal",
    );
  });

  it("refuses a staging rerun while DATABASE_URL is already staged", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      'test "$database_url_status" = "Deployed"',
      '[[ "$database_url_status" =~ ^(Deployed|Staged)$ ]]',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must refuse staged or partial runtime credentials",
    );
  });

  it("arms runtime-principal cleanup only after CREATE USER succeeds", () => {
    const root = createRepositoryFixture();
    const create =
      "            await provisioner.query(`CREATE USER ${account} IDENTIFIED BY '${password}'`);";
    const marker = `            fs.writeFileSync(process.env.CREATED_MARKER, \`${"${username}"}\\n\`, {
              flag: "wx",
              mode: 0o600,
            });`;
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      `${create}\n${marker}`,
      `${marker}\n${create}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must finish exact replacement-principal DML proof before credential staging begins",
    );
  });

  it("requires an attempt-owned marker before principal cleanup", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/stage-image-gen-credit-runtime-principal.yml",
      'test -f "$created_marker" && test "$stage_started" = 0',
      'test "$stage_started" = 0',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must clean up only a principal owned by this attempt",
    );
  });

  it("requires every successor Machine to prove the staged principal before readiness", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "EXPECTED_RUNTIME_PRINCIPAL_SHA256=$expected_principal_sha256 node $remote_probe",
      "node $remote_probe",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove every successor Machine uses the exact staged runtime principal before readiness evidence",
    );
  });

  it.each([
    ".github/workflows/deploy-production.yml",
    ".github/workflows/cleanup-image-gen-runtime-principals.yml",
    ".github/workflows/retire-image-gen-credit-provisioners.yml",
  ])(
    "executes the runtime-principal assignment through env without a shell in %s",
    (workflowPath) => {
      const workflow = fs.readFileSync(
        path.join(repoRoot, workflowPath),
        "utf8",
      );
      const command = workflow.match(
        /--command "((?:\/usr\/bin\/)?env EXPECTED_RUNTIME_PRINCIPAL_SHA256=\$(?:expected_principal_sha256|EXPECTED_RUNTIME_PRINCIPAL_SHA256) node (?:\$remote_probe|\/app\/dist\/billing-trigger-runtime-preflight\.cjs))"/,
      )?.[1];
      expect(command).toBeDefined();
      const [executable, assignment] = command.split(" ");
      const expectedHash = "a".repeat(64);
      const resolvedAssignment = assignment.replace(
        /\$(?:expected_principal_sha256|EXPECTED_RUNTIME_PRINCIPAL_SHA256)/,
        expectedHash,
      );
      const probeArgs = [
        process.execPath,
        "-e",
        "process.stdout.write(process.env.EXPECTED_RUNTIME_PRINCIPAL_SHA256 ?? '')",
      ];
      const options = {
        shell: false,
        encoding: "utf8",
        timeout: 5000,
        env: { PATH: process.env.PATH },
      };
      const result = spawnSync(
        executable,
        [resolvedAssignment, ...probeArgs],
        options,
      );
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(expectedHash);
      expect(result.stderr).toBe("");

      // Fly executes argv directly: a bare assignment is an executable name,
      // not a shell environment statement, and must not silently pass this test.
      const bareAssignment = spawnSync(resolvedAssignment, probeArgs, options);
      expect(bareAssignment.error?.code).toBe("ENOENT");
      expect(bareAssignment.status).toBeNull();
    },
  );

  it.each([
    [
      ".github/workflows/deploy-production.yml",
      "must prove every successor Machine uses the exact staged runtime principal before readiness evidence",
    ],
    [
      ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      "must reprove the exact principal and DML boundary on every Machine",
    ],
    [
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "must reprove the restricted principal on every Machine",
    ],
  ])(
    "rejects a bare runtime-principal assignment in %s",
    (workflowPath, error) => {
      const root = createRepositoryFixture();
      const workflow = fs.readFileSync(path.join(root, workflowPath), "utf8");
      const explicitCommand = workflow.match(
        /--command "(?:\/usr\/bin\/)?env EXPECTED_RUNTIME_PRINCIPAL_SHA256=\$(?:expected_principal_sha256|EXPECTED_RUNTIME_PRINCIPAL_SHA256) node (?:\$remote_probe|\/app\/dist\/billing-trigger-runtime-preflight\.cjs)"/,
      )?.[0];
      expect(explicitCommand).toBeDefined();
      replaceFixtureText(
        root,
        workflowPath,
        explicitCommand,
        explicitCommand.replace(/"(?:\/usr\/bin\/)?env /, '"'),
      );

      expect(() => validateProductionRepository(root)).toThrow(error);
    },
  );

  it("derives deploy successor count from reviewed desiredScale", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '.apps["image-gen"].desiredScale | to_entries | map(.value.count) | add',
      '.apps["image-gen"].processGroups | map(.count) | add',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove every successor Machine uses the exact staged runtime principal before readiness evidence",
    );
  });

  it("keeps obsolete-principal cleanup behind completed cutover and lock evidence", () => {
    const workflow = fs.readFileSync(
      path.join(
        repoRoot,
        ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      ),
      "utf8",
    );

    expect(workflow).toContain("environment: production-inspection");
    expect(workflow).toContain("environment: production");
    expect(workflow).toContain(
      'databaseSchemaTransition.state\' deploy/production/apps.json)" = "complete"',
    );
    expect(workflow).toContain(
      "$app.reviewedRollbackImages | index($bridge) | not",
    );
    expect(workflow).toContain("ACCOUNT LOCK");
    expect(workflow).toContain("ACCOUNT UNLOCK");
    expect(workflow).toContain("DROP USER");
    expect(workflow).toContain("now - lockedAt < 86_400_000");
    expect(workflow).toContain(
      '.path == ".github/workflows/cleanup-image-gen-runtime-principals.yml"',
    );
    expect(workflow).toContain('.event == "workflow_dispatch"');
    expect(workflow).not.toContain("MOLLIE_BILLING_ENABLED=true");
    expect(workflow).not.toContain("MOLLIE_LIVE_BILLING_ENABLED=true");
  });

  it("rejects reuse of the migration credential for runtime-principal cleanup", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      "secrets.IMAGE_GEN_DATABASE_PROVISIONER_URL",
      "secrets.IMAGE_GEN_DATABASE_MIGRATION_URL",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/cleanup-image-gen-runtime-principals.yml must never use the migration principal as a provisioner",
    );
  });

  it("rejects irreversible principal drop without its rollback window", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      "now - lockedAt < 86_400_000",
      "now - lockedAt < 0",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must preserve at least a 24-hour reviewed lock window",
    );
  });

  it("derives cleanup successor count from reviewed desiredScale", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      '.apps["image-gen"].desiredScale | to_entries | map(.value.count) | add',
      '.apps["image-gen"].processGroups | map(.count) | add',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must derive the exact successor count from reviewed desiredScale",
    );
  });

  it("keeps credit-provisioner retirement behind settled 0018 evidence", () => {
    const workflow = fs.readFileSync(
      path.join(
        repoRoot,
        ".github/workflows/retire-image-gen-credit-provisioners.yml",
      ),
      "utf8",
    );

    expect(workflow).toContain("environment: production-inspection");
    expect(workflow).toContain("environment: production");
    expect(workflow).toContain("group: production-deploy-image-gen");
    expect(workflow).toContain("queue: max");
    expect(workflow).toContain(
      "node scripts/retire-image-gen-credit-provisioners.mjs",
    );
    expect(workflow).toContain(
      "/contents/${encodedWorkflowPath}?ref=${run.head_sha}",
    );
    expect(workflow).toContain("!remoteWorkflow.equals(currentWorkflow)");
    expect(workflow).not.toContain("IMAGE_GEN_RETIREMENT_METADATA_READ_TOKEN");
    expect(workflow).not.toContain("gh secret delete");
    expect(workflow).not.toContain("flyctl deploy");
  });

  it("retains every credit-provisioner retirement run in the shared queue", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "  queue: max\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must retain every protected retirement run in the shared image-gen lock queue",
    );
  });

  it("requires the complete reviewed Machine topology before retirement", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "length == ($expected.app + $expected.worker)",
      "length >= 1",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject extra or missing settled Machines",
    );
  });

  it("requires byte-exact historical workflow provenance", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "!remoteWorkflow.equals(currentWorkflow)",
      "remoteWorkflow.length < 1",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject evidence produced by a different workflow implementation",
    );
  });

  it("requires the evidence run to come from the exact workflow path", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "run.path !== workflowPath ||",
      "false ||",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind every evidence artifact to the exact successful protected workflow source",
    );
  });

  it("requires every settled Machine to be started before retirement", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      '.state == "started"',
      '.state != "destroyed"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reprove every exact started Machine inside the bounded topology loop",
    );
  });

  it("keeps the runtime-principal proof inside the per-Machine loop", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      'for machine_id in "${machine_ids[@]}"; do',
      'for machine_id in "${machine_ids[@]:0:0}"; do',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reprove every exact started Machine inside the bounded topology loop",
    );
  });

  it("requires two protected production secret observations", () => {
    const root = createRepositoryFixture();
    replaceLastFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "    environment: production\n",
      "    environment: production-inspection\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use one inspection gate, two protected production observations, and exact secret-resolution boundaries",
    );
  });

  it("binds each approval environment to its exact retirement job", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "    environment: production-inspection\n",
      "    environment: production\n",
    );
    replaceLastFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "    environment: production\n",
      "    environment: production-inspection\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind preflight, mutation, and both secret observations to their exact protected jobs",
    );
  });

  it("rejects provisioner retirement before the completed cutover", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      'databaseSchemaTransition.state\' deploy/production/apps.json)" = "complete"',
      'databaseSchemaTransition.state\' deploy/production/apps.json)" = "expand_pending"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must wait for a completed schema cutover",
    );
  });

  it("rejects provisioner retirement that deletes the protected secret", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "credit_provisioner_secret_resolution_absent",
      "gh secret delete IMAGE_GEN_DATABASE_PROVISIONER_URL && credit_provisioner_secret_resolution_absent",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not use secret-inventory credentials, reuse migration credentials, remove secrets, deploy, mutate Machines or volumes, enable billing, or call product providers",
    );
  });

  it("requires two separated secret-absence observations", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "currentAge < 15_000",
      "currentAge < 0",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must separate the two protected absence observations",
    );
  });

  it("allows stale lock evidence to reach empty-inventory reconciliation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/retire-image-gen-credit-provisioners.yml",
      "if (!Number.isFinite(age) || age < 86_400_000) fail();",
      "if (!Number.isFinite(age) || age < 86_400_000 || age > 30 * 86_400_000) fail();",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must preserve the 24-hour minimum before drop or reconciliation",
    );
  });

  it("requires the exact settled runtime predecessor during image-gen rotation", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app } = stageImageGenReviewedRuntime(manifest);
    const predecessorImage = app.reviewedSettledPredecessor.image;

    app.reviewedRollbackImages = app.reviewedRollbackImages.filter(
      (image) => image !== predecessorImage,
    );
    delete app.reviewedRollbackConfigs[predecessorImage];
    delete app.reviewedRollbackArtifactKinds[predecessorImage];
    delete app.reviewedRollbackSourceCommits[predecessorImage];
    delete app.reviewedRollbackImageSchemaPhases[predecessorImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "retain only the bridge plus exact settled runtime predecessor",
    );
  });

  it("rejects removal of the settled predecessor and its rollback entries", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app } = stageImageGenReviewedRuntime(manifest);
    const predecessorImage = app.reviewedSettledPredecessor.image;

    delete app.reviewedSettledPredecessor;
    app.reviewedRollbackImages = app.reviewedRollbackImages.filter(
      (image) => image !== predecessorImage,
    );
    delete app.reviewedRollbackConfigs[predecessorImage];
    delete app.reviewedRollbackArtifactKinds[predecessorImage];
    delete app.reviewedRollbackSourceCommits[predecessorImage];
    delete app.reviewedRollbackImageSchemaPhases[predecessorImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "retain only the bridge plus exact settled runtime predecessor",
    );
  });

  it("rejects an additional runtime rollback beyond the settled predecessor", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app } = stageImageGenReviewedRuntime(manifest);
    const predecessor = app.reviewedSettledPredecessor;
    const extraImage = `registry.fly.io/${app.app}@sha256:${"c".repeat(64)}`;

    app.reviewedRollbackImages.push(extraImage);
    app.reviewedRollbackConfigs[extraImage] = {
      path: predecessor.path,
      sha256: predecessor.sha256,
    };
    app.reviewedRollbackArtifactKinds[extraImage] = "runtime";
    app.reviewedRollbackSourceCommits[extraImage] = "d".repeat(40);
    app.reviewedRollbackImageSchemaPhases[extraImage] = ["0016_expand"];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "retain only the bridge plus exact settled runtime predecessor",
    );
  });

  it.each([
    [
      "artifact kind",
      (app, image) => {
        app.reviewedRollbackArtifactKinds[image] = "migration-bridge";
      },
    ],
    [
      "schema range",
      (app, image) => {
        app.reviewedRollbackImageSchemaPhases[image] = [
          "0015_base",
          "0016_expand",
        ];
      },
    ],
  ])("rejects settled predecessor %s drift", (_label, mutate) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app } = stageImageGenReviewedRuntime(manifest);
    mutate(app, app.reviewedSettledPredecessor.image);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "retain only the bridge plus exact settled runtime predecessor",
    );
  });

  const inventoryWorkflow = ".github/workflows/database-inventory-diagnostic.yml";
  it.each([
    ["success", "completed", true],
    ["failure", "completed", false],
    [null, "in_progress", false],
  ])("requires the latest diagnostic source CI to pass (%s, %s)", async (conclusion, status, allowed) => {
    const sourceCommit = "a".repeat(40);
    const proof = verifySourceCi(sourceCommit, {
      repository: "owner/repo",
      token: "test",
      latestRun: true,
      fetchImpl: async (url) => {
        expect(url.searchParams.has("status")).toBe(false);
        const workflow = url.pathname.split("/").at(-2);
        const run = {
          head_sha: sourceCommit, head_branch: "main", event: "push",
          path: `.github/workflows/${workflow}`,
        };
        return {
          ok: true,
          json: async () => ({
            total_count: 2,
            workflow_runs: [
              { ...run, run_number: 4, conclusion: "success", status: "completed" },
              { ...run, run_number: 6, conclusion, status },
            ],
          }),
        };
      },
    });
    if (allowed) await expect(proof).resolves.toMatchObject({ sourceCommit });
    else await expect(proof).rejects.toThrow("no successful main push run");
  });
  it.each([
    ["pull request trigger", "  workflow_dispatch:", "  pull_request:"],
    ["rerun", " && github.run_attempt == '1'", ""],
    ["unprotected ref", " && github.ref_protected", ""],
    ["other workflow", 'test "$GITHUB_WORKFLOW_REF" =', 'echo ignored'],
    ["different workflow revision", 'test "$GITHUB_WORKFLOW_SHA" =', 'echo ignored'],
    ["other branch", "ref: ${{ github.sha }}", "ref: main"],
    ["mutable checkout", "d23441a48e516b6c34aea4fa41551a30e30af803", "main"],
    ["another environment", "environment: production", "environment: staging"],
    ["elevated permissions", "actions: read", "actions: write"],
    ["missing CI gate", '--verify-source-ci "$GITHUB_SHA"', '--help'],
    ["older successful run", " --latest-run", ""],
    ["stale main", "--jq .object.sha", "--jq .ref"],
    ["different secret", "secrets.FLY_DATABASE_MIGRATION_TOKEN", "secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN"],
    ["different audit preference", "secrets.FLY_DATABASE_AUDIT_TOKEN || ", ""],
    ["SQL proof", "mjs inventory-only", "mjs prove"],
    ["another step", "mjs inventory-only", "mjs inventory-only\n      - run: echo extra"],
  ])("rejects %s in the protected database diagnostic", (_reason, before, after) => {
    const root = createRepositoryFixture();
    replaceFixtureText(root, inventoryWorkflow, before, after);
    expect(() => validateProductionRepository(root)).toThrow(
      "exact reviewed production diagnostic workflow",
    );
  });

  it("refuses another workflow running the private database diagnostic", () => {
    const root = createRepositoryFixture();
    fs.appendFileSync(
      path.join(root, ".github/workflows/main.yml"),
      "\n      - run: node scripts/image-gen-credit-test-proof.mjs inventory-only\n",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "only through the protected diagnostic workflow",
    );
  });

  it("rejects a new unreviewed workflow holding only the database migration credential", () => {
    const root = createRepositoryFixture();
    fs.writeFileSync(
      path.join(root, ".github/workflows/unreviewed-diagnostic.yml"),
      "env:\n  DB_TOKEN: ${{ secrets.FLY_DATABASE_MIGRATION_TOKEN }}\n",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must use the reviewed verified-flyctl contract",
    );
  });

  it("rejects exposure of the audit token in another protected database workflow", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "secrets.FLY_DATABASE_MIGRATION_TOKEN",
      "secrets.fly_database_audit_token",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "restricted to the protected inventory and Test-proof workflows",
    );
  });

  it("rejects the remote setup-flyctl action in every production path", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "        shell: bash\n        run: |",
      "        uses: superfly/flyctl-actions/setup-flyctl@ed8efb33836e8b2096c7fd3ba1c8afe303ebbff1\n        run: |",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must never use an unverified remote flyctl installer",
    );
  });

  it("rejects the fly.io release resolver even when an installer remains pinned", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "https://github.com/superfly/flyctl/releases/download/v0.4.85/flyctl_0.4.85_Linux_x86_64.tar.gz",
      "https://api.fly.io/app/flyctl_releases/v0.4.85/flyctl_Linux_x86_64.tar.gz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must never use an unverified remote flyctl installer",
    );
  });

  it("rejects a flyctl asset from the wrong platform or URL", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "https://github.com/superfly/flyctl/releases/download/v0.4.85/flyctl_0.4.85_Linux_x86_64.tar.gz",
      "https://github.com/superfly/flyctl/releases/download/v0.4.85/flyctl_0.4.85_Linux_arm64.tar.gz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must download the exact Linux x86_64 flyctl asset",
    );
  });

  it("rejects a changed flyctl version pin", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "FLYCTL_VERSION: 0.4.85",
      "FLYCTL_VERSION: 0.4.86",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin the reviewed flyctl version",
    );
  });

  it("rejects a changed flyctl archive digest", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "c3b5ed05319adf8a265d68171758ea7b37bd340c5c3dc4e09e17fb6344b8ff90",
      "d3b5ed05319adf8a265d68171758ea7b37bd340c5c3dc4e09e17fb6344b8ff90",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must download the exact Linux x86_64 flyctl asset",
    );
  });

  it("requires the exact verified flyctl contract in the gateway rehearsal", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/gateway-state-rebaseline.yml",
      "flyctl_0.4.85_Linux_x86_64.tar.gz",
      "flyctl_0.4.85_Linux_arm64.tar.gz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must download the exact Linux x86_64 flyctl asset",
    );
  });

  it("rejects a second gateway rehearsal Fly-token job without verified flyctl", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/gateway-state-rebaseline.yml",
    );
    fs.appendFileSync(
      workflowPath,
      "\n  unsafe-rehearsal:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Unsafe Fly access\n        env:\n          FLY_API_TOKEN: ${{ secrets.FLY_GATEWAY_DEPLOY_TOKEN }}\n        run: flyctl status --app leaderbot-openclaw-gateway\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "every Fly-token job must install only the exact verified flyctl binary",
    );
  });

  it("rejects a flyctl installer without SHA verification", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '"$archive" | sha256sum --check --strict',
      'test -s "$archive"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must download the exact Linux x86_64 flyctl asset",
    );
  });

  it("rejects flyctl verification after archive extraction", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      '          printf \'%s  %s\\n\' \\\n            "c3b5ed05319adf8a265d68171758ea7b37bd340c5c3dc4e09e17fb6344b8ff90" \\\n            "$archive" | sha256sum --check --strict\n          tar --extract --gzip --file "$archive" --directory "$extract_dir" flyctl',
      '          tar --extract --gzip --file "$archive" --directory "$extract_dir" flyctl\n          printf \'%s  %s\\n\' \\\n            "c3b5ed05319adf8a265d68171758ea7b37bd340c5c3dc4e09e17fb6344b8ff90" \\\n            "$archive" | sha256sum --check --strict',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "before extraction or PATH exposure",
    );
  });

  it("rejects every new Fly-token job without the verified flyctl path", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    fs.appendFileSync(
      workflowPath,
      "\n  unsafe-fly-job:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Unsafe Fly access\n        env:\n          FLY_API_TOKEN: ${{ secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}\n        run: flyctl status --app leaderbot-fb-image-gen\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "every Fly-token job must install only the exact verified flyctl binary",
    );
  });

  it("never exposes a Fly token to the installer itself", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "        shell: bash\n        run: |",
      "        shell: bash\n        env:\n          FLY_API_TOKEN: ${{ secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}\n        run: |",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose Fly tokens only after the exact verified flyctl path is installed",
    );
  });

  it("documents the dedicated metadata-only recovery inspection secret", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "docs/operations/production-deployments.md",
      "FLY_RECOVERY_READONLY_TOKEN",
      "FLY_UNSCOPED_RECOVERY_TOKEN",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must document the recovery successor-inspection token",
    );
  });

  it("documents that automatic recovery has no SQL or customer-table access", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "docs/operations/production-deployments.md",
      "Automatic app recovery receives no SQL credential or database URL",
      "Automatic app recovery receives a read-only SQL credential",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must deny SQL and customer-table access to automatic recovery",
    );
  });

  it.each([
    ["repair", "prepare_command_csv", "prepare_command"],
    ["cleanup", "root_mysql_command_csv", "root_mysql_command"],
  ])(
    "rejects raw flyctl commands in %s-token creation",
    (_kind, variable, raw) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        "docs/operations/production-deployments.md",
        `--command-prefix "${"$"}${variable}"`,
        `--command-prefix "${"$"}${raw}"`,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        _kind === "cleanup"
          ? "must pass the complete reviewed cleanup-command prefix CSV field to flyctl"
          : "must pass only the reviewed repair-command CSV field to flyctl",
      );
    },
  );

  it.each([
    '--expiry 4h --command "$root_mysql_command_csv" --json',
    '--expiry 4h --command-prefix "/bin/sh" --json',
    "--expiry 4h --json",
  ])(
    "rejects an unusable or broadened cleanup credential: %s",
    (replacement) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        "docs/operations/production-deployments.md",
        '--expiry 4h --command-prefix "$root_mysql_command_csv" --json',
        replacement,
      );
      expect(() => validateProductionRepository(root)).toThrow(
        "must pass the complete reviewed cleanup-command prefix CSV field to flyctl",
      );
    },
  );

  it("requires the reviewed flyctl CSV field in the operator runbook", () => {
    const root = createRepositoryFixture();
    const filePath = path.join(
      root,
      "docs/operations/production-deployments.md",
    );
    const source = fs.readFileSync(filePath, "utf8");
    const reviewedCommand =
      '--expiry 4h --command-prefix "$prepare_command_csv" --command-prefix "$cleanup_command_csv" --json';
    expect(source).toContain(reviewedCommand);
    fs.writeFileSync(
      filePath,
      source.replaceAll(
        reviewedCommand,
        '--expiry 4h --command-prefix "/bin/sh" --json',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pass only the reviewed repair-command CSV field to flyctl",
    );
  });

  it("rejects a broad automatic-recovery database inspection principal", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "docs/operations/production-deployments.md",
      "No MySQL principal is provisioned to automatic no-review",
      "recovery inspection: exactly `SELECT`. No MySQL principal is provisioned to automatic no-review",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not provision database inspection or provider-write capability",
    );
  });

  it("keeps database-provider write authority out of production-recovery", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "docs/operations/production-deployments.md",
      "Never add a database-app write token",
      "Add `FLY_DATABASE_RECOVERY_TOKEN`, then never add a database-app write token",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not provision database inspection or provider-write capability",
    );
  });

  it("requires all three canonical production targets", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.apps["storage-proxy"];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "Production manifest must define exactly: gateway, image-gen, storage-proxy",
    );
  });

  it("rejects an unbounded production storage proxy", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/storage-proxy/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        'STORAGE_OPERATION_TIMEOUT_MS = "60000"',
        'STORAGE_OPERATION_TIMEOUT_MS = "900000"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must enforce the reviewed 60s R2 operation deadline",
    );
  });

  it("requires fail-closed shared storage-proxy rate limiting", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/index.ts",
      'app.use("/v1/storage", storageOperationRateLimiter)',
      "// operation limiter removed",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "storage proxy must fail closed on shared Redis rate limiting",
    );
  });

  it("requires the real shared-Redis storage-proxy CI test", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      'RUN_STORAGE_RATE_LIMIT_REDIS_INTEGRATION: "1"',
      'RUN_STORAGE_RATE_LIMIT_REDIS_INTEGRATION: "0"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must validate the independently locked storage proxy",
    );
  });

  it("requires the independent storage-proxy dependency audit", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/image-gen-ci.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "pnpm --dir storage-proxy audit --audit-level=moderate",
        "true # storage-proxy audit removed",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must validate the independently locked storage proxy",
    );
  });

  it("requires the storage-proxy runtime artifact label", () => {
    const root = createRepositoryFixture();
    const dockerfilePath = path.join(
      root,
      "apps/image-gen/storage-proxy/Dockerfile",
    );
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    fs.writeFileSync(
      dockerfilePath,
      dockerfile.replace(
        'io.leaderbot.artifact.kind="runtime"',
        'io.leaderbot.artifact.kind="unknown"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy production image must declare the runtime artifact kind",
    );
  });

  it("requires the exact global Node base digest in the storage-proxy image", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/Dockerfile",
      "ARG NODE_BASE_IMAGE=node:24-alpine@sha256:d32cdf619f63fe0471182d08996dd516c6275bb5fd31ae06e55a570bd9e1ad43",
      "ARG NODE_BASE_IMAGE=node:24-alpine",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use the exact globally pinned Node base digest",
    );
  });

  it("requires the exact global Node base digest in the image-gen image", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/Dockerfile",
      "ARG NODE_BASE_IMAGE=node:24-alpine@sha256:d32cdf619f63fe0471182d08996dd516c6275bb5fd31ae06e55a570bd9e1ad43",
      "ARG NODE_BASE_IMAGE=node:24-alpine",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use the exact globally pinned Node base digest",
    );
  });

  it("requires the pinned Node argument before the first Docker FROM", () => {
    const root = createRepositoryFixture();
    const relativePath = "apps/image-gen/Dockerfile";
    const dockerfilePath = path.join(root, relativePath);
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    const nodeArg =
      "ARG NODE_BASE_IMAGE=node:24-alpine@sha256:d32cdf619f63fe0471182d08996dd516c6275bb5fd31ae06e55a570bd9e1ad43";
    fs.writeFileSync(
      dockerfilePath,
      dockerfile
        .replace(`${nodeArg}\n`, "")
        .replace(
          "FROM ${NODE_BASE_IMAGE} AS build",
          `FROM \${NODE_BASE_IMAGE} AS build\n${nodeArg}`,
        ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use the exact globally pinned Node base digest",
    );
  });

  it("rejects a mutable gateway Dockerfile frontend", () => {
    const root = createRepositoryFixture();
    const dockerfilePath = path.join(root, "deploy/fly-gateway/Dockerfile");
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    fs.writeFileSync(
      dockerfilePath,
      `# syntax=docker/dockerfile:1.7\n${dockerfile}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not use a mutable Dockerfile frontend",
    );
  });

  it("requires the exact ffmpeg package pin and runtime label", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/Dockerfile",
      "ARG FFMPEG_VERSION=8.1.4-r0",
      "ARG FFMPEG_VERSION=8.1.4",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin ffmpeg exactly",
    );
  });

  it("declares the exact migration bridge base before the first FROM", () => {
    const root = createRepositoryFixture();
    const dockerfilePath = path.join(root, "apps/image-gen/Dockerfile");
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    const bridgeArg =
      "ARG MIGRATION_BRIDGE_BASE_IMAGE=registry.fly.io/leaderbot-fb-image-gen@sha256:28d862568aa3cb049ac4aba164bb1e01792691feec646ff87c657f72bd306804";
    fs.writeFileSync(
      dockerfilePath,
      dockerfile
        .replace(`${bridgeArg}\n`, "")
        .replace(
          "FROM ${NODE_BASE_IMAGE} AS build",
          `FROM \${NODE_BASE_IMAGE} AS build\n${bridgeArg}`,
        ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must declare its exact migration bridge base before the first FROM instruction",
    );
  });

  it("keys the CI cache on the storage-proxy workspace policy", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/image-gen-ci.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "            apps/image-gen/storage-proxy/pnpm-workspace.yaml\n",
        "",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must validate the independently locked storage proxy",
    );
  });

  it("forbids bypassing the storage-proxy workspace policy", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/image-gen-ci.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "pnpm --dir storage-proxy audit --audit-level=moderate",
        "pnpm --dir storage-proxy audit --audit-level=moderate --ignore-workspace",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy installs and audits must apply its local workspace policy",
    );
  });

  it("requires storage-proxy Fly liveness checks", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/storage-proxy/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace('path = "/healthz"', 'path = "/readyz"'),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "apps/image-gen/storage-proxy/fly.toml must define a /healthz service check",
    );
  });

  it("requires separate external storage-proxy readiness monitoring", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "https://leaderbot-storage-proxy.fly.dev/readyz",
      "https://leaderbot-storage-proxy.fly.dev/healthz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/production-uptime.yml must monitor /readyz",
    );
  });

  it("forbids the automatic legacy gateway health probe after direct Page cutover", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "https://leaderbot-fb-image-gen.fly.dev/healthz",
      "https://leaderbot-openclaw-gateway.fly.dev/healthz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/production-uptime.yml must not probe the legacy OpenClaw gateway after the Page callback is canonical",
    );
  });

  it("forbids alternate automatic probes to the legacy gateway host", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "https://leaderbot-fb-image-gen.fly.dev/healthz",
      "https://leaderbot-openclaw-gateway.fly.dev/readyz?source=uptime",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/production-uptime.yml must not probe the legacy OpenClaw gateway after the Page callback is canonical",
    );
  });

  it("forbids an interpolated automatic probe to the legacy gateway host", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '          body="$(mktemp)"\n',
      '          gateway_host="leaderbot-openclaw-gateway.fly.dev"\n          body="$(mktemp)"\n',
    );
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "https://leaderbot-fb-image-gen.fly.dev/healthz",
      "https://${gateway_host}/healthz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/production-uptime.yml must not probe the legacy OpenClaw gateway after the Page callback is canonical",
    );
  });

  it("forbids the DNS-equivalent trailing-dot gateway hostname", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "https://leaderbot-fb-image-gen.fly.dev/healthz",
      "https://leaderbot-openclaw-gateway.fly.dev./healthz",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      ".github/workflows/production-uptime.yml must not probe the legacy OpenClaw gateway after the Page callback is canonical",
    );
  });

  it("ignores a comment about the legacy gateway in the uptime workflow", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/production-uptime.yml",
    );
    fs.appendFileSync(
      workflowPath,
      "\n# Retired host: leaderbot-openclaw-gateway.fly.dev\n",
    );

    expect(() => validateProductionRepository(root)).not.toThrow();
  });

  it("does not allow the storage-proxy readiness path to be removed", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.apps["storage-proxy"].readinessCheckPath;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy must retain its exact external readiness monitor contract",
    );
  });

  it("does not allow the storage-proxy readiness monitor to be removed", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.apps["storage-proxy"].readinessMonitor;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy must retain its exact external readiness monitor contract",
    );
  });

  it("binds the legacy storage-proxy liveness fallback to its exact transition", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '"$artifact_kind" == "legacy-bootstrap" && "$transition_state" == "awaiting_attested_runtime"',
      '"$artifact_kind" == "legacy-bootstrap"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind legacy liveness and runtime readiness to the exact storage-proxy artifact transition",
    );
  });

  it("keeps a reviewed but undeployed storage runtime on the liveness check", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '"$artifact_kind" == "runtime" && "$transition_state" == "runtime_reviewed"',
      '"$artifact_kind" == "runtime"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind legacy liveness and runtime readiness to the exact storage-proxy artifact transition",
    );
  });

  it("fails closed for storage-proxy states outside the reviewed runtime transition", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '"$artifact_kind" != "runtime" || ( "$transition_state" != "runtime_deployed" && "$transition_state" != "complete" )',
      '"$artifact_kind" != "runtime"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind legacy liveness and runtime readiness to the exact storage-proxy artifact transition",
    );
  });

  it("accepts the exact post-deploy storage runtime transition", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app } = stageStorageProxyRuntime(manifest);
    app.artifactTransition.state = "runtime_deployed";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
  });

  it("derives the storage restore allowance only for the exact legacy tuple", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app, legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(
      allowsStorageProxyFirstTrustedBootstrapRestore(
        "storage-proxy",
        legacyImage,
        "none",
        root,
      ),
    ).toBe(true);
    expect(
      allowsStorageProxyFirstTrustedBootstrapRestore(
        "storage-proxy",
        legacyImage,
        "deploy-1-1",
        root,
      ),
    ).toBe(false);
    expect(
      allowsStorageProxyFirstTrustedBootstrapRestore(
        "storage-proxy",
        app.reviewedImage,
        "none",
        root,
      ),
    ).toBe(false);

    app.artifactTransition.state = "runtime_deployed";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    expect(
      allowsStorageProxyFirstTrustedBootstrapRestore(
        "storage-proxy",
        legacyImage,
        "none",
        root,
      ),
    ).toBe(false);
  });

  it.each([null, 438, ["2026.8.27-dev.1787839287"], "2026.8.27-dev.latest"])(
    "rejects malformed storage legacy flyctl metadata %j",
    (legacyFlyctlVersion) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      manifest.apps["storage-proxy"].artifactTransition.legacyFlyctlVersion =
        legacyFlyctlVersion;
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      expect(() => validateProductionRepository(root)).toThrow(
        "storage-proxy must declare its exact trusted artifact transition",
      );
    },
  );

  it("does not treat a deployed storage runtime as an unlabelled bootstrap", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app, legacyImage } = stageStorageProxyRuntime(manifest);
    app.artifactTransition.state = "runtime_deployed";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await expect(
      verifySettledBaseline("storage-proxy", "none", {
        rootDir: root,
        expectedImage: legacyImage,
      }),
    ).rejects.toThrow(
      "storage-proxy has no manifest-approved first trusted bootstrap",
    );
  });

  it("requires a credentialless manifest checkout for storage readiness", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "          persist-credentials: false\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must check out the exact manifest without persisting credentials",
    );
  });

  it("requires the manifest checkout in the storage readiness job", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/production-uptime.yml",
    );
    const checkoutStep = `      - name: Check out production readiness contract
        if: github.event_name != 'pull_request'
        uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false`;
    const source = fs.readFileSync(workflowPath, "utf8");
    expect(source).toContain(checkoutStep);
    const withoutReadinessCheckout = source.replace(`${checkoutStep}\n\n`, "");
    expect(withoutReadinessCheckout).not.toBe(source);
    const checkoutInHealthJob = withoutReadinessCheckout.replace(
      "\n  readiness:\n",
      `\n${checkoutStep}\n\n  readiness:\n`,
    );
    expect(checkoutInHealthJob).not.toBe(withoutReadinessCheckout);
    fs.writeFileSync(workflowPath, checkoutInHealthJob);

    expect(() => validateProductionRepository(root)).toThrow(
      "must check out the exact manifest without persisting credentials",
    );
  });

  it("requires the manifest checkout before the storage readiness probe", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/production-uptime.yml",
    );
    const checkoutStep = `      - name: Check out production readiness contract
        if: github.event_name != 'pull_request'
        uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false`;
    const source = fs.readFileSync(workflowPath, "utf8");
    expect(source).toContain(checkoutStep);
    const withoutCheckout = source.replace(`${checkoutStep}\n\n`, "");
    expect(withoutCheckout).not.toBe(source);
    fs.writeFileSync(
      workflowPath,
      `${withoutCheckout.trimEnd()}\n\n${checkoutStep}\n`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must check out the exact manifest without persisting credentials",
    );
  });

  it("refuses a storage readiness manifest checkout from another ref", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "          persist-credentials: false\n",
      "          persist-credentials: false\n          ref: deadbeef\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must check out the exact manifest without persisting credentials",
    );
  });

  it("requires exact liveness proof for the legacy storage-proxy transition", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '            grep -Fx "ok" "$body"\n',
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind legacy liveness and runtime readiness to the exact storage-proxy artifact transition",
    );
  });

  it("requires shared Redis readiness for the attested storage-proxy runtime", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      '          jq -e \'.ok == true and .rateLimiter == "shared_redis"\' "$body"\n',
      "          jq -e '.ok == true' \"$body\"\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify storage-proxy shared Redis readiness",
    );
  });

  it("does not require an undeployed storage-proxy readiness route on pull requests", () => {
    const root = createRepositoryFixture();
    replaceLastFixtureText(
      root,
      ".github/workflows/production-uptime.yml",
      "        if: github.event_name != 'pull_request'\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must defer storage-proxy readiness until post-deploy monitoring",
    );
  });

  it("requires deploy and rollback to prove storage-proxy readiness", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(
        "https://leaderbot-storage-proxy.fly.dev/readyz",
        "https://leaderbot-storage-proxy.fly.dev/healthz",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove storage-proxy liveness and shared-limiter readiness after deploy and rollback",
    );
  });

  it("gates rollback readiness on the reviewed storage-proxy image contract", () => {
    const root = createRepositoryFixture();
    replaceLastFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'if [[ "$rollback_kind" != "legacy-bootstrap" ]]; then',
      'if [[ "$rollback_kind" != "unreviewed-legacy" ]]; then',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove storage-proxy liveness and shared-limiter readiness after deploy and rollback",
    );
  });

  it("requires a bounded liveness wait before rollback identity verification", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "for attempt in {1..30}",
      "for attempt in {1..300}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove storage-proxy liveness and shared-limiter readiness after deploy and rollback",
    );
  });

  it("requires invoking the rollback liveness wait before identity verification", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "          wait_for_storage_proxy_health final\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove storage-proxy liveness and shared-limiter readiness after deploy and rollback",
    );
  });

  it("requires successor and restore recovery to prove storage-proxy readiness", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(
        "https://leaderbot-storage-proxy.fly.dev/readyz",
        "https://leaderbot-storage-proxy.fly.dev/healthz",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove restored storage-proxy liveness and shared-limiter readiness",
    );
  });

  it("gates recovered readiness on the reviewed storage-proxy image contract", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'if [[ "$rollback_kind" != "legacy-bootstrap" ]]; then',
      'if [[ "$rollback_kind" != "unreviewed-legacy" ]]; then',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove restored storage-proxy liveness and shared-limiter readiness",
    );
  });

  it("requires bounded recovery waits before restored identity verification", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "for attempt in {1..30}",
      "for attempt in {1..300}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove restored storage-proxy liveness and shared-limiter readiness",
    );
  });

  it("does not require storage-proxy health before recovery mutations", () => {
    const root = createRepositoryFixture();
    replaceLastFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          if test "$superseded" = false; then\n',
      '          wait_for_storage_proxy_health prior\n          if test "$superseded" = false; then\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove restored storage-proxy liveness and shared-limiter readiness",
    );
  });

  it("rejects deceptive storage-proxy readiness URL substrings", () => {
    for (const workflowFile of [
      ".github/workflows/deploy-production.yml",
      ".github/workflows/reconcile-production-deployment.yml",
    ]) {
      const root = createRepositoryFixture();
      const workflowPath = path.join(root, workflowFile);
      const workflow = fs.readFileSync(workflowPath, "utf8");
      fs.writeFileSync(
        workflowPath,
        workflow.replaceAll(
          "https://leaderbot-storage-proxy.fly.dev/readyz",
          "https://attacker.invalid/https://leaderbot-storage-proxy.fly.dev/readyz",
        ),
      );

      expect(() => validateProductionRepository(root)).toThrow(
        /must prove .*storage-proxy .*readiness/u,
      );
    }
  });

  it("rejects the retired global image-forward cap in gateway production", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        "[env]",
        '[env]\nMESSENGER_GATEWAY_DAILY_IMAGE_FORWARD_CAP = "1"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "fly.toml must not set retired MESSENGER_GATEWAY_DAILY_IMAGE_FORWARD_CAP",
    );
  });

  it("rejects the retired global Leaderbot event-forward cap in gateway production", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        "[env]",
        '[env]\nMESSENGER_GATEWAY_DAILY_LEADERBOT_EVENT_FORWARD_CAP = "1"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "fly.toml must not set retired MESSENGER_GATEWAY_DAILY_LEADERBOT_EVENT_FORWARD_CAP",
    );
  });

  it("requires artifact-specific schema verification across the bridge transition", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        "env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-artifact",
        "env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-expand",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bound artifact-specific schema verification below the Fly release timeout",
    );
  });

  it("bounds the in-Machine verifier below Fly's outer release timeout", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      "timeout -k 30s 8m env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-artifact",
      "env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-artifact",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bound artifact-specific schema verification below the Fly release timeout",
    );
  });

  it("requires green CI for the exact deployment workflow source", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--verify-source-ci "$GITHUB_SHA"',
        '--verify-source-ci "$REVIEWED_IMAGE"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require green CI for the exact deployment source",
    );
  });

  it("requires green CI for the exact schema-transition workflow source", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--verify-source-ci "$GITHUB_SHA"',
        '--verify-source-ci "$BRIDGE_SOURCE"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require green CI for the exact transition source",
    );
  });

  it("keeps deployment secrets out of whole-job scope", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "          FLY_API_TOKEN: ${{ secrets.FLY_GATEWAY_DEPLOY_TOKEN }}",
        "      FLY_API_TOKEN: ${{ secrets.FLY_GATEWAY_DEPLOY_TOKEN }}",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must scope production secrets to only the steps that use them",
    );
  });

  it("authenticates Fly config validation with the exact app token", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      - name: Validate Fly configuration\n        timeout-minutes: 2\n        working-directory: apps/image-gen\n        env:\n          FLY_API_TOKEN: ${{ secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}",
      "      - name: Validate Fly configuration\n        timeout-minutes: 2\n        working-directory: apps/image-gen\n        env:\n          FLY_API_TOKEN: ${{ secrets.FLY_GATEWAY_DEPLOY_TOKEN }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must authenticate each Fly config validation with its exact app-scoped token",
    );
  });

  it("reserves the enlarged deploy job timeouts", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "    timeout-minutes: 150",
      "    timeout-minutes: 80",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reserve time for image-gen deploy and verified rollback",
    );
  });

  it("gives image-gen deploy and rollback enough time to drain safely", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      - name: Deploy reviewed image-gen config\n        id: deploy\n        timeout-minutes: 35",
      "      - name: Deploy reviewed image-gen config\n        id: deploy\n        timeout-minutes: 20",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must leave room for the 10m release command, 5m worker drain, rollout, and verification",
    );
  });

  it("requires the reversible billing-trigger probe before image-gen rollout", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "Billing trigger runtime preflight passed.",
      "Billing trigger probe skipped.",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run the exact bounded, reversible billing-trigger probe before image-gen rollout",
    );
  });

  it("allows the pre-deploy billing-trigger probe gate to run only after final schema completion", () => {
    const root = createRepositoryFixture();
    const workflow = fs.readFileSync(
      path.join(root, ".github/workflows/deploy-production.yml"),
      "utf8",
    );
    const probeStep = workflow
      .split("- name: Probe production billing triggers before rollout")[1]
      ?.split("- name: Deploy reviewed image-gen config")[0];
    expect(probeStep).toContain(
      'if [[ "$transition_target" = "0018_credit_checkout_reservation" && "$transition_state" != "complete" ]]; then',
    );
  });

  it("requires exact cleanup of the uploaded billing-trigger probe", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '--command "test ! -e $remote_probe"',
      '--command "true"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run the exact bounded, reversible billing-trigger probe before image-gen rollout",
    );
  });

  it("arms remote cleanup before a partial billing-trigger probe upload", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const cleanupArm = "          remote_uploaded=true\n";
    const uploadEnd = "            --mode 0400\n";
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow
        .replace(cleanupArm, "")
        .replace(uploadEnd, `${uploadEnd}${cleanupArm}`),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run the exact bounded, reversible billing-trigger probe before image-gen rollout",
    );
  });

  it("captures bounded classified image-gen startup diagnostics before rollback", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '          head -n 120 "$filtered_events"',
      '          cat "$filtered_events"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture only bounded, classified image-gen startup metadata before rollback",
    );
  });

  it("binds image-gen startup diagnostics to the exact candidate identity", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '                      (.config.env.LEADERBOT_DEPLOYMENT_IDENTITY // "") ==\n                      $identity',
      '                      (.config.env.LEADERBOT_DEPLOYMENT_IDENTITY // "") !=\n                      $identity',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture only bounded, classified image-gen startup metadata before rollback",
    );
  });

  it("requires a durable status-bearing image-gen diagnostic artifact", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      - name: Upload image-gen startup diagnostics",
      "      - name: Omit image-gen startup diagnostics",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture only bounded, classified image-gen startup metadata before rollback",
    );
  });

  it("requires scalar-safe image-gen startup log normalization", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'if ($parsedPayload | type) == "object"',
      'if ($parsedPayload | type) != "object"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture only bounded, classified image-gen startup metadata before rollback",
    );
  });

  it("caps classified diagnostics for every candidate Machine", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'head -n 20 "$machine_events"',
      'cat "$machine_events"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture only bounded, classified image-gen startup metadata before rollback",
    );
  });

  it("requires immutable bridge and runtime schema markers", () => {
    const root = createRepositoryFixture();
    const dockerfilePath = path.join(root, "apps/image-gen/Dockerfile");
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    fs.writeFileSync(
      dockerfilePath,
      dockerfile.replace(
        "'runtime' > /app/.leaderbot-artifact-kind",
        "'migration-bridge' > /app/.leaderbot-artifact-kind",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must include the hashed migration contract and exact schema range",
    );
  });

  it("requires the reversible billing-trigger probe in the runtime artifact", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/package.json",
      "--outfile=dist/billing-trigger-runtime-preflight.cjs",
      "--outfile=dist/missing-billing-trigger-runtime-preflight.cjs",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen build:docker must bundle the reversible billing-trigger runtime probe",
    );
  });

  it("accepts the protected one-shot Test payment operator workflow", () => {
    expect(() =>
      validateTestPaymentOperatorWorkflow(createRepositoryFixture()),
    ).not.toThrow();
  });

  it.each([
    ["workflow_dispatch:", "push:", "only a manual event"],
    ["if: github.ref == 'refs/heads/main'", "if: always()", "protected main"],
    [
      "environment: production",
      "environment: production-inspection",
      "protected main",
    ],
    [
      "group: production-deploy-image-gen",
      "group: operator-independent",
      "shared deployment lock",
    ],
    [
      "cancel-in-progress: false",
      "cancel-in-progress: true",
      "shared deployment lock",
    ],
    [
      "secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN",
      "secrets.FLY_DATABASE_MIGRATION_TOKEN",
      "only the existing app token",
    ],
    [
      "OPERATOR_EXPECTED_EPOCH: ${{ inputs.expected_epoch }}",
      "OPERATOR_EXPECTED_EPOCH: 1",
      "all four reviewed inputs",
    ],
    [
      "persist-credentials: false",
      "persist-credentials: true",
      "without persisted credentials",
    ],
    ["npm run production:validate", "true", "validate checked-out source"],
    [
      "node scripts/image-gen-test-payment-operator.mjs",
      "node scripts/image-gen-test-payment-operator.mjs\n          node scripts/image-gen-test-payment-operator.mjs",
      "exactly once",
    ],
    [
      "node scripts/image-gen-test-payment-operator.mjs",
      "node scripts/image-gen-test-payment-operator.mjs ${{ inputs.request_id }}",
      "pass GitHub expressions through step env",
    ],
  ])(
    "rejects weakened Test operator workflow: %s",
    (original, replacement, message) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/enable-image-gen-test-payments.yml",
        original,
        replacement,
      );
      expect(() => validateTestPaymentOperatorWorkflow(root)).toThrow(message);
    },
  );

  it.each([
    ["run.head_sha !== input.workflowSourceSha", "false"],
    ["run.actor?.id", "input.actorId"],
    ["run.triggering_actor?.id", "input.actorId"],
    ["main.object?.sha !== input.workflowSourceSha", "false"],
    ['await artifactCi("image-gen", input.image, verify)', "Promise.resolve()"],
    ['"--source-digest"', '"--unbound-source"'],
    ["if (remoteHash !==", "if (false && remoteHash !=="],
    ["fresh.releaseWatermark !== baseline.releaseWatermark", "false"],
    ["evidence.remoteRemoved = true", "evidence.remoteRemoved = false"],
    ["evidence.containerRemoved = true", "evidence.containerRemoved = false"],
    ["/bin/rm -f ${remote}", "test -e ${remote}"],
    [
      "if (!evidence.success) process.exitCode = 1",
      "if (!evidence.success) process.exitCode = 0",
    ],
  ])(
    "rejects removed Test operator controller binding: %s",
    (original, replacement) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        "scripts/image-gen-test-payment-operator.mjs",
        original,
        replacement,
      );
      expect(() => validateTestPaymentOperatorWorkflow(root)).toThrow(
        /Test payment operator/,
      );
    },
  );

  it.each([
    [
      "apps/image-gen/package.json",
      "server/cli/enableTestPayments.ts",
      "server/cli/other.ts",
      "must bundle the exact Test payment operator command",
    ],
    [
      "apps/image-gen/package.json",
      "pnpm run build:test-payment-operator && ",
      "",
      "must bundle the exact Test payment operator command",
    ],
    [
      "apps/image-gen/Dockerfile",
      "test -s /app/dist/enable-test-payments.cjs",
      "true",
      "must package and syntax-check the Test payment operator command",
    ],
    [
      "apps/image-gen/Dockerfile",
      "node --check /app/dist/enable-test-payments.cjs",
      "true",
      "must package and syntax-check the Test payment operator command",
    ],
    [
      ".github/workflows/build-production-artifacts.yml",
      'docker run --rm "$ARTIFACT_IMAGE" test -s /app/dist/enable-test-payments.cjs',
      'docker run --rm "$ARTIFACT_IMAGE" true',
      "must inspect the bundled Test payment operator command",
    ],
    [
      ".github/workflows/build-production-artifacts.yml",
      'docker run --rm --entrypoint node "$ARTIFACT_IMAGE" --check /app/dist/enable-test-payments.cjs',
      'docker run --rm "$ARTIFACT_IMAGE" true',
      "must syntax-check the bundled Test payment operator command",
    ],
    [
      ".github/workflows/image-gen-ci.yml",
      'docker run --rm "$image" test -s /app/dist/enable-test-payments.cjs',
      'docker run --rm "$image" true',
      "must inspect and syntax-check the Test payment operator command",
    ],
    [
      ".github/workflows/image-gen-ci.yml",
      'docker run --rm --entrypoint node "$image" --check /app/dist/enable-test-payments.cjs',
      'docker run --rm "$image" true',
      "must inspect and syntax-check the Test payment operator command",
    ],
  ])(
    "guards Test payment operator packaging in %s: %s",
    (file, original, replacement, message) => {
      const root = createRepositoryFixture();
      replaceFixtureText(root, file, original, replacement);
      expect(() => validateProductionRepository(root)).toThrow(message);
    },
  );

  it("requires the reversible billing-trigger probe in the migration bridge", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/Dockerfile",
      "COPY --from=build /app/dist/billing-trigger-runtime-preflight.cjs ./dist/billing-trigger-runtime-preflight.cjs",
      "COPY --from=build /app/dist/billing-trigger-runtime-preflight.cjs ./dist/missing-billing-trigger-runtime-preflight.cjs",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen migration bridge must package and validate the deploy billing-trigger runtime probe",
    );
  });

  it("requires the trusted bridge artifact to expose the deploy billing-trigger probe", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      'docker run --rm "$ARTIFACT_IMAGE" test -s /app/dist/billing-trigger-runtime-preflight.cjs',
      'docker run --rm "$ARTIFACT_IMAGE" true',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must inspect the bridge billing-trigger runtime probe at the deploy extraction path",
    );
  });

  it("requires the billing trigger probe in the disposable MySQL lane", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      "server/billingExecution.mysql.test.ts",
      "server/missingBillingExecution.mysql.test.ts",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must run the billing trigger probe against disposable MySQL",
    );
  });

  it.each([
    "server/creditWalletSchema.mysql.test.ts",
    "server/creditCheckoutReservationSchema.mysql.test.ts",
    "server/creditPaymentFlow.mysql.test.ts",
  ])("requires %s in the disposable MySQL lane", (testPath) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      testPath,
      `server/missing-${path.basename(testPath)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must run every credit schema and payment-flow boundary against disposable MySQL",
    );
  });

  it("keeps runtime artifacts on the exact supported 0018 phase", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      'kind="runtime"\n              schema_minimum="0018_credit_checkout_reservation"\n              schema_maximum="0018_credit_checkout_reservation"',
      'kind="runtime"\n              schema_minimum="0018_credit_checkout_reservation"\n              schema_maximum="0017_contract"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "runtime artifacts must remain exactly 0018_credit_checkout_reservation",
    );
  });

  it("rejects a Docker runtime that claims unsupported pre-0018 compatibility", () => {
    const root = createRepositoryFixture();
    const dockerfilePath = path.join(root, "apps/image-gen/Dockerfile");
    const dockerfile = fs.readFileSync(dockerfilePath, "utf8");
    const marker =
      'io.leaderbot.schema.maximum="0018_credit_checkout_reservation"';
    const runtimeMarkerIndex = dockerfile.lastIndexOf(marker);
    expect(runtimeMarkerIndex).toBeGreaterThan(0);
    fs.writeFileSync(
      dockerfilePath,
      `${dockerfile.slice(0, runtimeMarkerIndex)}io.leaderbot.schema.maximum="0017_contract"${dockerfile.slice(runtimeMarkerIndex + marker.length)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "runtime artifact must stay on the exact 0018_credit_checkout_reservation schema range",
    );
  });

  it.each([
    ".github/workflows/image-gen-ci.yml",
    ".github/workflows/image-gen-migration-smoke.yml",
  ])("keeps %s runtime label checks on exact 0018", (workflowPath) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      workflowPath,
      `io.leaderbot.schema.maximum" }}' "$image")" = "0018_credit_checkout_reservation"`,
      `io.leaderbot.schema.maximum" }}' "$image")" = "0017_contract"`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      `${workflowPath} must assert the exact 0018_credit_checkout_reservation runtime image range`,
    );
  });

  it("requires pinned attestations from the trusted artifact builder", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/build-production-artifacts.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(
        "actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6",
        "actions/attest@v4",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin every attestation step",
    );
  });

  it("requires the pilot image to match the verified predecessor and rebuilt distribution", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      'bash scripts/check-owner-pilot-distribution.sh "$ARTIFACT_BASE_IMAGE" "$ARTIFACT_IMAGE" "$GITHUB_SHA" "$builder_tar"',
      'echo "Distribution check skipped"',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must compare the assembled pilot with its builder and reviewed predecessor",
    );
  });

  it("keeps the production Fly token out of dependency and build steps", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/build-production-artifacts.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "    steps:\n",
        "    env:\n      FLY_API_TOKEN: ${{ secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}\n    steps:\n",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose Fly tokens only after the exact verified flyctl path is installed",
    );
  });

  it("does not fall back to another app token when a registry secret is missing", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/build-production-artifacts.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "${{ secrets.FLY_STORAGE_PROXY_DEPLOY_TOKEN }}",
        "${{ inputs.target == 'storage-proxy' && secrets.FLY_STORAGE_PROXY_DEPLOY_TOKEN || secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must scope each Fly token to its exact fail-closed registry-auth step",
    );
  });

  it("removes registry credentials before attestation and upload", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/build-production-artifacts.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "docker logout registry.fly.io",
        "echo registry credential retained",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must remove registry credentials before attestation and upload",
    );
  });

  it("removes both deploy-job registry credentials before uploads", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "docker logout registry.fly.io",
        "echo registry credential retained",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must remove every private registry credential before deploy and upload",
    );
  });

  it("accepts one signing binding when the exact runtime is both desired and rollback", () => {
    const root = createPhotoActivationFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const app = manifest.apps["image-gen"];
    expect(app.reviewedRollbackImages).toContain(app.reviewedImage);
    expect(app.reviewedSettledPredecessor.image).toBe(app.reviewedImage);
    expect(Object.keys(app.reviewedArtifactRepositories)).toEqual(
      expect.arrayContaining([app.reviewedImage]),
    );
    expect(Object.keys(app.reviewedArtifactRepositories)).toHaveLength(
      new Set([app.reviewedImage, ...app.reviewedRollbackImages]).size,
    );
    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
  });

  it("still rejects duplicate rollback entries for a same-image config transition", () => {
    const root = createPhotoActivationFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const app = manifest.apps["image-gen"];
    expect(app.reviewedRollbackImages).toContain(app.reviewedImage);
    app.reviewedRollbackImages.push(app.reviewedImage);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    expect(() => validateProductionRepository(root)).toThrow(
      "reviewedRollbackImages must not contain duplicates",
    );
  });

  it.each(
    ["current release", "historical same-image activation"].flatMap((stage) =>
      ["missing", "unrelated", "extra"].map((mutation) => [stage, mutation]),
    ),
  )("rejects %s %s artifact repository binding", (stage, mutation) => {
    const root = stage === "current release"
      ? createRepositoryFixture()
      : createPhotoActivationFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const app = manifest.apps["image-gen"];
    if (mutation === "missing") delete app.reviewedArtifactRepositories[app.reviewedImage];
    if (mutation === "unrelated") app.reviewedArtifactRepositories[app.reviewedImage] = "attacker/leaderbot-facebook";
    if (mutation === "extra") app.reviewedArtifactRepositories["unreviewed-image"] = "Dj-Shortcut/leaderbot-facebook";
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    expect(() => validateProductionRepository(root)).toThrow("must pin the signing repository");
  });

  it.each([
    ["image-gen", "REVIEWED_IMAGE"],
    ["image-gen", "rollback_image"],
    ["storage-proxy", "REVIEWED_IMAGE"],
    ["storage-proxy", "rollback_image"],
  ])("rejects omitted artifact identity verification for %s %s", (target, variable) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      `node scripts/verify-production-artifact-attestation.mjs ${target} "$${variable}"`,
      "true",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must verify each exact desired and rollback artifact",
    );
  });

  it("binds the schema transition to the trusted builder workflow", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll("--signer-workflow", "--untrusted-workflow"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind the trusted builder workflow",
    );
  });

  it("re-proves the successful settled release immediately before schema DDL", () => {
    const root = createRepositoryFixture();
    replaceLastFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "--settled-live image-gen",
      "--trust-settled-live image-gen",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove the exact settled release once before approval and twice around protected recovery work",
    );
  });

  it("compares the exact settled release tuple immediately before schema DDL", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'test "$current_tuple" = "$settled_tuple"',
      'test -n "$current_tuple"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must refuse a release or Machine change immediately before schema DDL",
    );
  });

  it("never derives the schema-transition identity from shadow Fly config", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'settled_state="$(node scripts/validate-production-deployment.mjs \\\n            --settled-live image-gen \\\n            --output-json)"',
      'settled_state="$(flyctl config show --app leaderbot-fb-image-gen)"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must derive the bridge identity only from the release-bound settled-live result",
    );
  });

  it("requires the release-bound settled result as structured JSON", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "            --output-json)",
      ")",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must parse both settled release proofs as structured JSON",
    );
  });

  it("requires an exact deploy identity from the release-bound settled result", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '(.identity | type == "string" and test("^deploy-[0-9]+-[0-9]+$"))',
      ".identity",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate the exact deployment identity in both settled release tuples",
    );
  });

  it("requires the exact release history in both settled results", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '(.releaseWatermark | type == "string" and test("^[a-f0-9]{64}$"))',
      ".releaseWatermark",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate the exact Fly release history in both settled release tuples",
    );
  });

  it("runs schema live-state inspection outside the production approval environment", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "environment: production-inspection",
      "environment: production",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run one metadata-only settled preflight in production-inspection",
    );
  });

  it("requires a fresh database snapshot before the expand migration", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace("volumes snapshots create", "volumes snapshots list"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture each old snapshot inventory before selecting each fresh result",
    );
  });

  it("rejects schema-wide DELETE in the credit definer grant helper", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/scripts/credit-migration-definer-grants.mjs",
      '${schema}.${provisioner.escapeId("credit_wallets")}',
      "${schema}.*",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not broaden DELETE, delegate grants, or log database identities",
    );
  });

  it("requires exact provisioner privilege inspection before definer grants", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/scripts/credit-migration-definer-grants.mjs",
      "SHOW GRANTS FOR CURRENT_USER()",
      "SELECT CURRENT_USER()",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must inspect the provisioner's effective privileges before mutation",
    );
  });

  it("pins the fixed-output definer grant runner in the bridge", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/scripts/run-credit-migration-definer-grants.mjs",
      "Credit migration definer grants verified.",
      "Dynamic database success",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must emit only the fixed success marker",
    );
  });

  it("pins redacted definer grant failure categories", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/scripts/run-credit-migration-definer-grants.mjs",
      "migration_connection_failed",
      "database connection failed",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must classify migration connection failure without serializing it",
    );
  });

  it("requires exact effective-grant verification in the provisioner bootstrap contract", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/image-gen-credit-provisioner-bootstrap-contract.mjs",
      "export function assertProvisionerGrants",
      "function inspectProvisionerGrants",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify the resulting effective provisioner grants",
    );
  });

  it("forbids passing the provisioner URL through a GitHub CLI argument", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/image-gen-credit-provisioner-bootstrap-contract.mjs",
      '    "--env",\n    environment,',
      '    "--env",\n    environment,\n    "--body",',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not serialize credentials, identities, grants, or dynamic failures",
    );
  });

  it("arms provisioner-account cleanup before the first account mutation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "accountMayExist = true;\n      await rootSession.execute(sql.createStatement",
      "accountMayExist = false;\n      await rootSession.execute(sql.createStatement",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must arm account cleanup before the first account mutation",
    );
  });

  it("requires the exact quoted flyctl StringSlice field", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      `\`"\${ROOT_MYSQL_REMOTE_COMMAND.replaceAll('"', '""')}"\``,
      `ROOT_MYSQL_REMOTE_COMMAND.replaceAll('"', '""')`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose the exact RFC 4180 flyctl StringSlice field",
    );
  });

  it("requires protected-secret observation under the database lock", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "await deps.observeSecretState(signal)",
      '"absent"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must retain an absent-secret orphan without mutation",
    );
  });

  it("requires an absent-secret orphan to fail closed without mutation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "if (orphans.length !== 0)",
      "if (orphans.length < 0)",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must retain an absent-secret orphan without mutation",
    );
  });

  it("requires a final absence proof before protected-secret publication", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "await deps.assertSecretPresence(false, signal);\n      await rootSession.assertLockHeld(signal);\n\n      secretMayExist = true;",
      "await rootSession.assertLockHeld(signal);\n\n      secretMayExist = true;",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reprove secret absence and arm cleanup before publishing the protected secret",
    );
  });

  it("passes the provisioner URL to GitHub only through stdin", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "input: storedProvisionerUrl",
      "input: undefined",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pass the provisioner URL through stdin",
    );
  });

  it.each([
    "scripts/image-gen-credit-provisioner-bootstrap-contract.test.mjs",
    "scripts/provision-image-gen-credit-provisioner.test.mjs",
  ])("pins bootstrap test %s in the production contract suite", (testPath) => {
    const root = createRepositoryFixture();
    replaceFixtureText(root, "package.json", ` ${testPath}`, "");

    expect(() => validateProductionRepository(root)).toThrow(
      `package.json test:production-contracts must include exact ${testPath}`,
    );
  });

  it("pins the credit-provisioner retirement contract in the production suite", () => {
    const root = createRepositoryFixture();
    const testPath = "scripts/retire-image-gen-credit-provisioners.test.mjs";
    replaceFixtureText(root, "package.json", ` ${testPath}`, "");

    expect(() => validateProductionRepository(root)).toThrow(
      `package.json test:production-contracts must include exact ${testPath}`,
    );
  });

  it("preserves the provisioner retirement recovery window", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/retire-image-gen-credit-provisioners.mjs",
      "const MIN_DROP_AGE_MS = 24 * 60 * 60 * 1_000",
      "const MIN_DROP_AGE_MS = 0",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must preserve at least a 24-hour recovery window",
    );
  });

  it("keeps provisioner retirement failures metadata-only", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/retire-image-gen-credit-provisioners.mjs",
      "function fail() {",
      "console.error('database failure');\nfunction fail() {",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose only fixed markers and must not mutate deployments, secrets, billing, or providers",
    );
  });

  it("requires the fixed post-transition evidence failure stage", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/retire-image-gen-credit-provisioners.mjs",
      "credit_provisioner_retirement_failed_stage=evidence_write_after_transition",
      "credit_provisioner_retirement_failed_stage=unknown",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must identify post-transition evidence-write failures without dynamic details",
    );
  });

  it("does not accept a production-contract test path as a substring", () => {
    const root = createRepositoryFixture();
    const testPath = "scripts/provision-image-gen-credit-provisioner.test.mjs";
    replaceFixtureText(
      root,
      "package.json",
      ` ${testPath}`,
      ` prefixed/${testPath}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      `package.json test:production-contracts must include exact ${testPath}`,
    );
  });

  it("rejects a loopback port probe that Fly does not own atomically", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      '"0:3306"',
      "`${randomInt(20_000, 50_001)}:3306`",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must let Fly atomically allocate the local proxy port",
    );
  });

  it("preserves the account after protected-secret publication may start", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/provision-image-gen-credit-provisioner.mjs",
      "if (secretMayExist) {\n      cleanupComplete = false;",
      "if (secretMayExist) {\n      cleanupComplete = true;",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must preserve the account once protected-secret publication may have started",
    );
  });

  it("validates the protected provisioner URL before the bridge receives it", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "new URL(process.env.DATABASE_PROVISIONER_URL)",
      "new URL(process.env.DATABASE_MIGRATION_URL)",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate the provisioner URL before exposing it to the bridge",
    );
  });

  it("uploads durable snapshot evidence before any live credit DDL", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    const workflowPath = path.join(root, relativePath);
    const workflow = fs.readFileSync(workflowPath, "utf8");
    const uploadStart = workflow.indexOf(
      "      - name: Upload immutable pre-credit recovery evidence before DDL",
    );
    const applyStart = workflow.indexOf(
      "      - name: Apply only the reviewed 0017 and 0018 credit migrations",
    );
    const verifyStart = workflow.indexOf(
      "      - name: Verify the exact 0018 credit schema",
    );
    expect(uploadStart).toBeGreaterThan(-1);
    expect(applyStart).toBeGreaterThan(uploadStart);
    expect(verifyStart).toBeGreaterThan(applyStart);
    const uploadStep = workflow.slice(uploadStart, applyStart);
    fs.writeFileSync(
      workflowPath,
      `${workflow.slice(0, uploadStart)}${workflow.slice(applyStart, verifyStart)}${uploadStep}${workflow.slice(verifyStart)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must snapshot and repair the exact migration role, inspect the schema, and durably upload recovery evidence before definer grants or credit DDL",
    );
  });

  it("rejects definer grants before durable recovery evidence", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    const workflowPath = path.join(root, relativePath);
    const workflow = fs.readFileSync(workflowPath, "utf8");
    const grantStart = workflow.indexOf(
      "      - name: Grant the exact credit procedure definer table privileges",
    );
    const applyStart = workflow.indexOf(
      "      - name: Apply only the reviewed 0017 and 0018 credit migrations",
    );
    const inspectionStart = workflow.indexOf(
      "      - name: Inspect the exact live schema phase without changing it",
    );
    expect(grantStart).toBeGreaterThan(inspectionStart);
    expect(applyStart).toBeGreaterThan(grantStart);
    const grantStep = workflow.slice(grantStart, applyStart);
    fs.writeFileSync(
      workflowPath,
      `${workflow.slice(0, inspectionStart)}${grantStep}${workflow.slice(inspectionStart, grantStart)}${workflow.slice(applyStart)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must snapshot and repair the exact migration role, inspect the schema, and durably upload recovery evidence before definer grants or credit DDL",
    );
  });

  it("requires a fresh credential snapshot before the bounded migration-role repair", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    const workflowPath = path.join(root, relativePath);
    const workflow = fs.readFileSync(workflowPath, "utf8");
    const snapshotStart = workflow.indexOf(
      "      - name: Snapshot the exact pre-repair credential boundary",
    );
    const repairStart = workflow.indexOf(
      "      - name: Repair and verify only the approved migration-principal rights",
    );
    const inspectionStart = workflow.indexOf(
      "      - name: Inspect the exact live schema phase without changing it",
    );
    expect(snapshotStart).toBeGreaterThan(-1);
    expect(repairStart).toBeGreaterThan(snapshotStart);
    expect(inspectionStart).toBeGreaterThan(repairStart);
    const repairStep = workflow.slice(repairStart, inspectionStart);
    fs.writeFileSync(
      workflowPath,
      `${workflow.slice(0, snapshotStart)}${repairStep}${workflow.slice(snapshotStart, repairStart)}${workflow.slice(inspectionStart)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must snapshot and repair the exact migration role, inspect the schema, and durably upload recovery evidence before definer grants or credit DDL",
    );
  });

  it("requires the migration-role repair to verify only a fixed success marker", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '[[ "$repair_status" -eq 0 && "$output" = "credit_migration_principal_ready" ]]',
      '[[ "$repair_status" -eq 0 && -n "$output" ]]',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must accept only the fixed successful repair marker",
    );
  });

  it.each([
    [
      "scripts/repair-image-gen-credit-migration-principal.mjs",
      "superOnly: postDdl",
      "superOnly: false",
      "must restrict completed 0017 and 0018 preparation to conditional SUPER only",
    ],
    [
      "scripts/image-gen-credit-migration-principal-repair-contract.mjs",
      'superOnly && missing.some((privilege) => privilege !== "SUPER")',
      "superOnly && false",
      "must reject schema-rights mutation when resuming completed credit history",
    ],
    [
      "scripts/image-gen-credit-migration-principal-repair-contract.mjs",
      "(superOnly && allowIncompleteDefinerTablePrivileges)",
      "false",
      "must reject incomplete definer rights during SUPER-only resume",
    ],
    [
      "scripts/repair-image-gen-credit-migration-principal.mjs",
      'return phase === "0016_expand";',
      "return true;",
      "must allow incomplete definer rights only for the exact pregrant history",
    ],
    [
      "scripts/repair-image-gen-credit-migration-principal.mjs",
      "allowIncompleteDefinerTablePrivileges: pregrant,",
      "allowIncompleteDefinerTablePrivileges: true,",
      "must bind prepare, rollback, and cleanup definer checks to the observed phase",
    ],
  ])(
    "preserves bounded SUPER-only resume in %s",
    (file, before, after, message) => {
      const root = createRepositoryFixture();
      replaceFixtureText(root, file, before, after);
      expect(() => validateProductionRepository(root)).toThrow(message);
    },
  );

  it.each([
    [
      "Verify temporary SUPER is absent before the recovery snapshot",
      "Record exact pre-credit recovery point",
    ],
    [
      "Restore approved migration rights only after recovery proof",
      "Create fresh snapshot from the exact 0016 base",
    ],
  ])("rejects misplaced recovery-rights step %s", (stepName, targetName) => {
    const root = createRepositoryFixture();
    const file = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(file, "utf8");
    const start = workflow.indexOf(`      - name: ${stepName}\n`);
    const end = workflow.indexOf("      - name: ", start + 1);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const step = workflow.slice(start, end);
    const removed = workflow.slice(0, start) + workflow.slice(end);
    const target = removed.indexOf(`      - name: ${targetName}\n`);
    expect(target).toBeGreaterThan(-1);
    fs.writeFileSync(
      file,
      removed.slice(0, target) + step + removed.slice(target),
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must snapshot and repair the exact migration role",
    );
  });

  it.each([
    ['test "$RECOVERY_TEMPORARY_SUPER_ABSENT" = true', "true"],
    ["temporarySuperAbsent:true", "temporarySuperAbsent:false"],
    [".snapshot.temporarySuperAbsent==true", ".snapshot.restoreVerified==true"],
  ])("requires privilege-clean recovery evidence: %s", (before, after) => {
    const root = createRepositoryFixture();
    const file = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(file, "utf8");
    expect(workflow).toContain(before);
    fs.writeFileSync(file, workflow.replaceAll(before, after));
    expect(() => validateProductionRepository(root)).toThrow(
      "must prove and retain temporary SUPER absence in recovery evidence",
    );
  });

  it("requires the migration-role repair to select the explicit prepare operation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "--operation prepare",
      "--operation revoke-super",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must explicitly select the bounded migration-role preparation",
    );
  });

  it("requires fail-closed temporary SUPER cleanup after migration", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '[[ "$cleanup_status" -eq 0 && "$output" = "credit_migration_principal_super_revoked" ]]',
      '[[ "$cleanup_status" -eq 0 && "$output" = "credit_migration_principal_ready" ]]',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must accept only the fixed successful SUPER cleanup marker",
    );
  });

  it("keeps database snapshot authority out of the private root session", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "secrets.FLY_DATABASE_REPAIR_EXEC_TOKEN",
      "secrets.FLY_DATABASE_MIGRATION_TOKEN",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      /short-lived Machine-exec token|must not expose the snapshot and tunnel token/,
    );
  });

  it("requires fixed-output failure handling for migration-role repair", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "credit_migration_principal_repair_cleanup_incomplete",
      "credit_migration_principal_repair_failed_again",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify the live tunnel and surface only fixed migration-repair outcomes",
    );
  });

  it("requires the single-Exec controller as the prepare default", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/repair-image-gen-credit-migration-principal.mjs",
      "runPrepare = prepareCreditMigrationPrincipalViaExec,",
      "runPrepare = repairCreditMigrationPrincipal,",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind prepare to the single-Exec controller without root SSH fallback",
    );
  });

  it.each([
    [
      "scripts/image-gen-principal-prepare-driver.mjs",
      "if (!verificationFailed) await acquire(locks.accept);",
      "await acquire(locks.accept);",
      "must retain exact grant approval, verification and bounded failure handling",
    ],
    [
      "scripts/image-gen-principal-prepare-exec.mjs",
      'schemaStatementCases(parsed, databaseName, "revoke", "@added")',
      'schemaStatementCases(parsed, databaseName, "revoke", "@before_mask")',
      "must hold the same lock and compensate only its approved delta",
    ],
    [
      "scripts/provision-image-gen-credit-provisioner-exec.mjs",
      "value.exit_code !== 0",
      "Number(value.exit_code ?? 0) !== 0",
      "must use only one bounded fixed-wrapper Exec request",
    ],
  ])(
    "rejects a weakened prepare boundary in %s",
    (file, before, after, message) => {
      const root = createRepositoryFixture();
      replaceFixtureText(root, file, before, after);
      expect(() => validateProductionRepository(root)).toThrow(message);
    },
  );

  it.each([
    [
      'const API_ORIGIN = "https://api.machines.dev";',
      'const API_ORIGIN = "https://untrusted.invalid";',
      "must use only the fixed Machines API origin",
    ],
    [
      'const DATABASE_APP = "leaderbot-portal-mysql";',
      'const DATABASE_APP = "another-app";',
      "must target only the reviewed database app",
    ],
    [
      "${DATABASE_APP}/machines/${machineId}/exec",
      "${DATABASE_APP}/machines/different-machine/exec",
      "must bind Exec to the exact database Machine endpoint",
    ],
    [
      'redirect: "error",',
      'redirect: "follow",',
      "must refuse redirects and bind the single POST to cancellation",
    ],
    [
      "command: buildSuperCleanupExecArgv(stdin),",
      'cmd: "mysql -uroot",',
      "must deliver bounded SQL as one quoted argument through the reviewed cleanup command",
    ],
    [
      "command: buildSuperCleanupExecArgv(stdin),",
      'command: buildSuperCleanupExecArgv(""),',
      "must deliver bounded SQL as one quoted argument through the reviewed cleanup command",
    ],
    [
      "Buffer.byteLength(stdin) > MAX_STDIN_BYTES",
      "false",
      "must bound the SQL request body before dispatch",
    ],
    [
      "response.status !== 200 ||",
      "false ||",
      "must reject unsuccessful or redirected Exec responses",
    ],
    [
      "if (bytes > MAX_RESPONSE_BYTES) fail();",
      "if (false) fail();",
      "must bound streamed response bytes",
    ],
    [
      '!Object.hasOwn(value, "exit_code") ||',
      "false ||",
      "must reject missing exit status, remote failure, signals and SQL stderr",
    ],
    [
      "value.exit_code !== 0 ||",
      "Number(value.exit_code ?? 0) !== 0 ||",
      "must reject missing exit status, remote failure, signals and SQL stderr",
    ],
    [
      'value.stderr !== ""',
      "false",
      "must reject missing exit status, remote failure, signals and SQL stderr",
    ],
    [
      "value.stdout === resultMarker(nonce, result)",
      "value.stdout.includes(result)",
      "must require the exact invocation-bound terminal marker",
    ],
    [
      "const LOCK = CREDIT_MIGRATION_PRINCIPAL_REPAIR_LOCK;",
      'const LOCK = "different-lock";',
      "must retain the existing principal repair lock",
    ],
    [
      'operation: "revoke",',
      'operation: "grant",',
      "must limit the batch mutation to revoking temporary SUPER",
    ],
    [
      "completed.failed ||",
      "false ||",
      "must require both verifier approvals before accepting success",
    ],
    [
      "!verifiedAfter ||",
      "false ||",
      "must require both verifier approvals before accepting success",
    ],
    [
      "AbortSignal.timeout(DEADLINE_MS)",
      "new AbortController().signal",
      "must bound the complete handshake and response lifecycle",
    ],
    [
      "    return parseSuperCleanupExecResponse(",
      "    await fetchImpl(url, {});\n    return parseSuperCleanupExecResponse(",
      "must make one Exec request without automatic retry or SSH fallback",
    ],
    [
      'import { randomBytes } from "node:crypto";',
      'import { randomBytes } from "node:crypto";\nimport { RootMysqlSession } from "./provision-image-gen-credit-provisioner.mjs";',
      "must make one Exec request without automatic retry or SSH fallback",
    ],
  ])("rejects cleanup Exec boundary drift: %s", (before, after, message) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/image-gen-super-cleanup-exec.mjs",
      before,
      after,
    );
    expect(() => validateProductionRepository(root)).toThrow(message);
  });

  it.each([
    [
      "runCleanup = revokeTemporaryCreditMigrationSuperViaExec,",
      "runCleanup = repairCreditMigrationPrincipal,",
    ],
    [
      "      account: initial.account,\n      databaseName: initial.databaseName,",
      '      account: { username: "another-user", hostname: "%" },\n      databaseName: initial.databaseName,',
    ],
    [
      "      verify,\n      signal,\n      onStage,",
      "      verify: async () => {},\n      signal,\n      onStage,",
    ],
    [
      "      verify,\n      signal,\n      onStage,",
      "      verify,\n      signal: new AbortController().signal,\n      onStage,",
    ],
  ])(
    "binds revoke-only cleanup to its verified runner inputs: %s",
    (before, after) => {
      const root = createRepositoryFixture();
      replaceLastFixtureText(
        root,
        "scripts/repair-image-gen-credit-migration-principal.mjs",
        before,
        after,
      );
      expect(() => validateProductionRepository(root)).toThrow(
        "must bind revoke-only Exec to the current account, phase, verifier and signal without root SSH fallback",
      );
    },
  );

  it("does not permit an SSH fallback inside prepare", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/repair-image-gen-credit-migration-principal.mjs",
      "    return await runPrepare({",
      "    const fallback = new RootMysqlSession();\n    return await runPrepare({",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must bind prepare to the single-Exec controller without root SSH fallback",
    );
  });

  it.each(["missing", "substring", "duplicate"])(
    "rejects %s cleanup Exec semantic test registration",
    (kind) => {
      const root = createRepositoryFixture();
      const testPath = "scripts/image-gen-super-cleanup-exec.test.mjs";
      const replacement =
        kind === "missing"
          ? ""
          : kind === "substring"
            ? ` prefixed/${testPath}`
            : ` ${testPath} ${testPath}`;
      replaceFixtureText(root, "package.json", ` ${testPath}`, replacement);
      expect(() => validateProductionRepository(root)).toThrow(
        `package.json test:production-contracts must include exact ${testPath}`,
      );
    },
  );

  it("requires a live TCP database probe immediately before migration-role repair", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    const workflowPath = path.join(root, relativePath);
    const workflow = fs.readFileSync(workflowPath, "utf8");
    const repairStart = workflow.indexOf(
      "      - name: Repair and verify only the approved migration-principal rights",
    );
    const repairEnd = workflow.indexOf(
      "      - name: Inspect the exact live schema phase without changing it",
      repairStart,
    );
    const repairStep = workflow
      .slice(repairStart, repairEnd)
      .replace(
        'n.createConnection(13306,"127.0.0.1"',
        'n.createConnection(13307,"127.0.0.1"',
      );
    fs.writeFileSync(
      workflowPath,
      `${workflow.slice(0, repairStart)}${repairStep}${workflow.slice(repairEnd)}`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify the live tunnel and surface only fixed migration-repair outcomes",
    );
  });

  it("uploads the pre-repair recovery reference before root mutation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "${{ runner.temp }}/leaderbot-schema-transition/credential-boundary-snapshot.json",
      "${{ runner.temp }}/leaderbot-schema-transition/missing.json",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must durably upload the pre-repair recovery reference before root mutation",
    );
  });

  it("requires a baseline-aware fresh snapshot selector", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'node scripts/select-fresh-fly-snapshot.mjs "$before" "$current" "$snapshot_started_at"',
      'jq -c ".[0]" "$current"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must capture each old snapshot inventory before selecting each fresh result",
    );
  });

  it("does not assume snapshot creation supports JSON output", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'flyctl volumes snapshots create "$volume_id" --app "$db_app"',
      'flyctl volumes snapshots create "$volume_id" --app "$db_app" --json',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "instead of assuming create supports JSON",
    );
  });

  it("binds the live database Machine to the exact reviewed volume", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'select(.state=="started" and any(.config.mounts[]?; .volume==$volume and .path=="/var/lib/mysql"))',
      'select(.state=="started" and any(.config.mounts[]?; .path=="/var/lib/mysql"))',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind the database Machine to the exact reviewed volume and mount path",
    );
  });

  it("binds the migration principal to the local database tunnel", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'u.hostname!=="127.0.0.1"||u.port!=="13306"',
      'u.hostname!=="leaderbot-portal-mysql.internal"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must restrict the migration principal URL to the local protected tunnel",
    );
  });

  it("binds resumed recovery evidence to the exact workflow source", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '.id==$runId and .run_attempt==$runAttempt and .status=="completed" and (.head_sha|test("^[a-f0-9]{40}$")) and .head_branch=="main" and .event=="workflow_dispatch" and .path==".github/workflows/image-gen-schema-transition.yml"',
      '.head_branch=="main"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind resume evidence to the exact protected workflow run and source",
    );
  });

  it("retains the restore-probe until its exit evidence is verified", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "--restart no",
      "--restart no --rm",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must retain the probe until its exact exit evidence is verified",
    );
  });

  it.each([
    "scripts/fly-restore-probe-status.mjs",
    "scripts/fly-restore-probe-status.test.mjs",
    "scripts/retire-image-gen-repair-exec-token.mjs",
    "scripts/retire-image-gen-repair-exec-token.test.mjs",
    "scripts/image-gen-migration-super-cleanup-evidence.mjs",
    "scripts/image-gen-migration-super-cleanup-evidence.test.mjs",
  ])("requires recovery safety file %s", (relativePath) => {
    const root = createRepositoryFixture();
    fs.unlinkSync(path.join(root, relativePath));

    expect(() => validateProductionRepository(root)).toThrow(
      `Missing ${relativePath}`,
    );
  });

  it.each([
    ["    environment: production", "    environment: preview"],
    ["--operation revoke-super)", "--operation prepare)"],
    ["FLY_DATABASE_CLEANUP_EXEC_TOKEN", "FLY_DATABASE_REPAIR_EXEC_TOKEN"],
  ])("rejects cleanup-only workflow authority drift", (before, after) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-migration-super.yml",
      before,
      after,
    );
    expect(() => validateProductionRepository(root)).toThrow();
  });

  it.each(["missing", "substring", "duplicate"])(
    "rejects %s repair-token retirement test registration",
    (kind) => {
      const root = createRepositoryFixture();
      const testPath = "scripts/retire-image-gen-repair-exec-token.test.mjs";
      const replacement =
        kind === "missing"
          ? ""
          : kind === "substring"
            ? ` prefixed/${testPath}`
            : ` ${testPath} ${testPath}`;
      replaceFixtureText(root, "package.json", ` ${testPath}`, replacement);
      expect(() => validateProductionRepository(root)).toThrow(
        `package.json test:production-contracts must include exact ${testPath}`,
      );
    },
  );

  it.each([
    ["missing", ""],
    ["substring", " prefixed/scripts/fly-restore-probe-status.test.mjs"],
    [
      "duplicate",
      " scripts/fly-restore-probe-status.test.mjs scripts/fly-restore-probe-status.test.mjs",
    ],
  ])(
    "rejects %s restore-probe production test registration",
    (_label, replacement) => {
      const root = createRepositoryFixture();
      const testPath = "scripts/fly-restore-probe-status.test.mjs";
      replaceFixtureText(root, "package.json", ` ${testPath}`, replacement);

      expect(() => validateProductionRepository(root)).toThrow(
        `package.json test:production-contracts must include exact ${testPath}`,
      );
    },
  );

  it("does not require automatic probe removal through an unrelated Docker flag", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    expect(workflow).toContain("docker run --rm");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll("docker run --rm", "docker run"),
    );

    expect(() => validateProductionRepository(root)).not.toThrow();
  });

  it("keeps the restore probe free of SSH authority", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '-- -c "$probe"',
      '-- -c "$probe"\n          flyctl ssh console --app "$db_app"',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must not use SSH or Machine-exec with the migration token",
    );
  });

  it("runs the fixed restore probe as the Machine entrypoint", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '-- -c "$probe"',
      '-- -c "sleep 1200"',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must run the fixed restore probe as the Machine entrypoint",
    );
  });

  it("bounds the restore-probe status poll", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "probe_deadline=$((SECONDS + 480))",
      "probe_deadline=$((SECONDS + 48000))",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must bound the restore-probe status poll",
    );
  });

  it("handles a fast probe exit even if flyctl missed started state", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '-- -c "$probe" || probe_launch_status=$?',
      '-- -c "$probe"',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must run the fixed restore probe as the Machine entrypoint",
    );
  });

  it("requires verified exit evidence, not only stopped state", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "node scripts/fly-restore-probe-status.mjs",
      "node scripts/accept-stopped.mjs",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must verify structured exit evidence instead of accepting a stopped Machine",
    );
  });

  it.each([
    [
      "probe_sha256=\"$(printf '%s' \"$probe\" | sha256sum | cut -d' ' -f1)\"",
      'probe_sha256="unchecked"',
      "must hash the runner-owned restore command",
    ],
    [
      '--expected-image "$mysql_image"',
      '--expected-image "$observed_image"',
      "must bind probe results to the reviewed immutable MySQL image",
    ],
    [
      '--expected-probe-sha256 "$probe_sha256"',
      '--expected-probe-sha256 "$observed_hash"',
      "must bind probe results to the exact runner-owned restore command",
    ],
  ])("pins restore execution evidence: %s", (before, after, message) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      before,
      after,
    );
    expect(() => validateProductionRepository(root)).toThrow(message);
  });

  it("does not retry failed exit verification", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'if test "$result" != 2; then',
      "if false; then",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must retry only pending probe verification",
    );
  });

  it("fails when no exit proof arrives", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'if test "$probe_verified" != true; then',
      "if false; then",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must fail closed when exit evidence never arrives",
    );
  });

  it("requires the runner-side timeout marker even when the inner probe marker remains", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    replaceFixtureText(
      root,
      relativePath,
      "printf '%s\\n' mysql_restore_probe_failed",
      ":",
    );
    expect(fs.readFileSync(path.join(root, relativePath), "utf8")).toContain(
      'printf "%s\\n" mysql_restore_probe_failed',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must emit a metadata-only runner failure marker when restore exit evidence never arrives",
    );
  });

  it("does not expose raw database diagnostics", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'printf "%s\\n" mysql_restore_probe_failed',
      'printf "%s\\n" mysql_restore_probe_failed; tail -n 120 /tmp/mysql-restore-probe.log',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must not emit raw restored database diagnostics",
    );
  });

  it("rejects restore-probe verification decoys outside the exact step", () => {
    const root = createRepositoryFixture();
    const relativePath = ".github/workflows/image-gen-schema-transition.yml";
    replaceFixtureText(
      root,
      relativePath,
      '-- -c "$probe"',
      '-- -c "sleep 1200"',
    );
    fs.appendFileSync(path.join(root, relativePath), '\n# -- -c "$probe"\n');
    expect(() => validateProductionRepository(root)).toThrow(
      "must run the fixed restore probe as the Machine entrypoint",
    );
  });

  it("allows only a non-recursive restore mount-root ownership repair", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "chown mysql:root /var/lib/mysql",
      "chown -R mysql:root /var/lib/mysql",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must restore only the disposable mount-root ownership expected by the pinned MySQL image",
    );
  });

  it("requires every restored base-table check to report status OK", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'test "$invalid" = 0',
      "true",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must fail unless every restored base-table check reports status OK",
    );
  });

  it("keeps the restore-probe outer timeout above all bounded subphases", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "        timeout-minutes: 25",
      "        timeout-minutes: 17",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must give the bounded Machine start and exit poll enough outer time",
    );
  });

  it("allows failed in-job probes but rejects unknown cleanup states", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '.state|IN("starting","started","stopping","stopped","suspended","created","failed")',
      '.state|IN("started","stopped","suspended","created","failed","destroying")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must allow only exact restore-probe cleanup in known removable states",
    );
  });

  it("requires the exact restore volume before always-cleanup can delete a failed probe", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '$volume!="" and ([.config.mounts[]? | select(.volume==$volume and .path=="/var/lib/mysql")] | length)==1 and (.config.mounts|length)==1',
      '([.config.mounts[]? | select(.path=="/var/lib/mysql")] | length)>=1',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind failed-probe cleanup to the exact name, metadata, and single restore-volume mount tuple",
    );
  });

  it("requires a Fly-compatible bounded restore-volume name before creation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      'name="lbr_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"',
      'name="leaderbot_restore_probe_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must create a Fly-compatible exact run-and-attempt restore volume",
    );
  });

  it("passes workflow input through env instead of a run expression", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      '          test -z "$RECOVERY_RUN_ID"',
      '          test -z "${{ inputs.recovery_run_id }}"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pass GitHub expressions through step env",
    );
  });

  it("requires the independent schema-probe cleanup workflow", () => {
    const root = createRepositoryFixture();
    fs.unlinkSync(
      path.join(root, ".github/workflows/cleanup-image-gen-schema-probes.yml"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "Missing .github/workflows/cleanup-image-gen-schema-probes.yml",
    );
  });

  it("allows cleanup to select only exact reserved restore-probe names", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      'test("^leaderbot-restore-probe-[0-9]+-[0-9]+$")',
      'test(".+")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must identify probe Machines only by the reserved exact run-attempt name",
    );
  });

  it("allows failed restore probes but rejects every unknown cleanup state", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      '.state|IN("started","stopped","suspended","created","failed")',
      '.state|IN("started","stopped","suspended","created","failed","destroying")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must allow cleanup of only exact restore probes in known removable states",
    );
  });

  it("keeps failed-probe cleanup bound to one exact metadata and mount tuple", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      'and (.config.mounts|length)==1\' <<<"$machine"',
      'and (.config.mounts|length)>=1\' <<<"$machine"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind cleanup to the exact name, metadata, and single restore-volume mount tuple",
    );
  });

  it("obtains manual cleanup approval before entering the shared lock", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "    needs: approve\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must obtain protected production approval before its reviewerless protected-main mutation job enters the shared image-gen lock",
    );
  });

  it("never lets the approval job hold the shared image-gen lock", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "    timeout-minutes: 5\n    environment: production",
      "    timeout-minutes: 5\n    concurrency:\n      group: production-deploy-image-gen\n      cancel-in-progress: false\n      queue: max\n    environment: production",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must obtain protected production approval before its reviewerless protected-main mutation job enters the shared image-gen lock",
    );
  });

  it("keeps cleanup mutation out of a second reviewer-gated environment wait", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "    environment: production-schema-cleanup\n",
      "    environment: production\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must isolate the approved mutation in its protected-main reviewerless environment",
    );
  });

  it("rejects automatic workflow-run orphan cleanup", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "on:\n  workflow_dispatch:\n",
      'on:\n  workflow_run:\n    workflows: ["Apply reviewed image-gen schema expand"]\n    types: [completed]\n  workflow_dispatch:\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run only as a reviewer-approved protected-main manual dispatch",
    );
  });

  it("runs manual schema cleanup only from protected main", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "if: github.ref == 'refs/heads/main'",
      "if: always()",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject manual cleanup from every non-main ref before requesting production approval",
    );
  });

  it("does not expose the reviewer-gated database token to an hourly schedule", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "  workflow_dispatch:\n",
      '  schedule:\n    - cron: "17 * * * *"\n  workflow_dispatch:\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run only as a reviewer-approved protected-main manual dispatch",
    );
  });

  it("requires production approval before orphan probe deletion", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "    environment: production\n",
      "    environment: production-recovery\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require reviewer-gated production approval before orphan cleanup",
    );
  });

  it("never gives the reviewerless recovery environment a database-app token", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-schema-probes.yml",
      "FLY_DATABASE_MIGRATION_TOKEN",
      "FLY_DATABASE_RECOVERY_TOKEN",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use the reviewer-gated database migration token",
    );
  });

  it("requires independent reconciliation after interrupted deploys", () => {
    const root = createRepositoryFixture();
    fs.unlinkSync(
      path.join(root, ".github/workflows/reconcile-production-deployment.yml"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "Missing .github/workflows/reconcile-production-deployment.yml",
    );
  });

  it("skips the image-gen queue dispatch only for the explicit pre-start refusal output", () => {
    const yaml = fs.readFileSync(path.join(repoRoot, ".github/workflows/deploy-production.yml"), "utf8");
    const deploy = yaml.split("\n  deploy-image-gen:\n")[1].split(/^  \S.*:\s*$/m)[0];
    const name = "Confirm Page window refusal before Fly started";
    const markers = deploy.split(`      - name: ${name}\n`);
    expect(markers).toHaveLength(2);
    expect(markers[0]).toContain("\n        id: consent_window\n");
    expect(markers[0]).toContain("\n        id: deploy\n");
    expect(markers[0]).toContain("no_fly_start: ${{ steps.page_window_refusal.outputs.no_fly_start }}");
    expect(markers[1].split("\n      - name:")[0].trim()).toBe([
      "id: page_window_refusal",
      "        if: failure() && ((steps.consent_window.outcome == 'failure' && steps.deploy.outcome == 'skipped') || (steps.deploy.outcome == 'failure' && steps.deploy.outputs.window_rejected == 'true'))",
      '        run: echo "no_fly_start=true" >> "$GITHUB_OUTPUT"',
    ].join("\n"));
    const queue = yaml.split("\n  queue-recovery-image-gen:\n")[1].split(/^  \S.*:\s*$/m)[0];
    expect(queue).toContain("- name: Dispatch exact protected recovery\n        if: always() && needs.deploy-image-gen.outputs.no_fly_start != 'true'\n");
  });

  it("recovers on completion unless the actual Page refusal or a real previous dispatch succeeded", () => {
    const yaml = fs.readFileSync(path.join(repoRoot, ".github/workflows/recover-completed-production-deployment.yml"), "utf8");
    // Start just after the attempt-scoped jobs read. Exercise both real jq predicates and their shell decisions.
    const decision = yaml.split('attempts/$SOURCE_RUN_ATTEMPT/jobs?per_page=100")"\n')[1]
      .split("\n  dispatch-recovery:")[0];
    const marker = (conclusion) => ({ name: "Confirm Page window refusal before Fly started", conclusion });
    const deploy = (...steps) => ({ name: "Deploy image-gen", steps });
    const dispatched = (conclusion) => ({ name: "Dispatch exact protected recovery", conclusion });
    const queue = (...steps) => ({ name: "Queue exact image-gen recovery after failed deploy", conclusion: "success", steps });
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "leaderbot-recovery-output-"));
    tempDirs.push(outDir);
    const output = path.join(outDir, "github-output");
    function recoveryNeeded(jobs, target = "image-gen") {
      fs.writeFileSync(output, "");
      execFileSync("bash", ["-euo", "pipefail", "-c", decision], {
        env: { PATH: process.env.PATH, jobs: JSON.stringify({ jobs }), target,
          SOURCE_RUN_ID: "123", SOURCE_RUN_ATTEMPT: "1", GITHUB_OUTPUT: output },
      });
      return fs.readFileSync(output, "utf8").split("\n").filter(line => line.startsWith("needed="));
    }
    expect(recoveryNeeded([deploy(marker("success"))])).toEqual(["needed=false"]);
    expect(recoveryNeeded([deploy(), queue(dispatched("success"))])).toEqual(["needed=false"]);
    for (const jobs of [
      [], [deploy()], [deploy(marker("failure"))], [deploy(marker("cancelled"))], [deploy(marker("skipped"))],
      [deploy(marker("success"), marker("success"))], [deploy(marker("success")), deploy()],
      [{ name: "Other job", steps: [marker("success")] }],
      [deploy({ name: "Similar refusal", conclusion: "success" })],
      [deploy(), queue()], [deploy(marker("cancelled")), queue(dispatched("skipped"))],
      [deploy(), queue(dispatched("failure"))], [deploy(), queue(dispatched("cancelled"))],
      [deploy(), queue(dispatched("success"), dispatched("success"))],
    ]) expect(recoveryNeeded(jobs), JSON.stringify(jobs)).toEqual(["needed=true"]);
    expect(recoveryNeeded([deploy(marker("success"))], "gateway")).toEqual(["needed=true"]);
  });

  it("requires completion recovery when the parent dispatcher disappears", () => {
    const root = createRepositoryFixture();
    fs.unlinkSync(
      path.join(
        root,
        ".github/workflows/recover-completed-production-deployment.yml",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "Missing .github/workflows/recover-completed-production-deployment.yml",
    );
  });

  it("captures recovery protocol v1 in every durable rollback plan", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'printf \'%s\\n\' "v1" > "$RUNNER_TEMP/leaderbot-release/recovery-protocol.txt"',
      'printf \'%s\\n\' "v2" > "$RUNNER_TEMP/leaderbot-release/recovery-protocol.txt"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind the durable image-gen rollback schema evidence to the reviewed manifest and rollback image before strict capture succeeds",
    );
  });

  it("rejects missing recovery protocol before a production recovery credential", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'node "$RECOVERY_CONTROLLER" --validate-recovery-protocol "$RUNNER_TEMP/leaderbot-recovery/recovery-protocol.txt" --root-dir "$GITHUB_WORKSPACE"',
      'test -s "$RUNNER_TEMP/leaderbot-recovery/recovery-protocol.txt"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify controller hash and recovery protocol before exposing any production credential for recover-gateway",
    );
  });

  it("binds current protected controller code before checking out interrupted data", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "ref: ${{ github.sha }}",
      "ref: ${{ needs.inspect.outputs.source_sha }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind current protected controller code before treating the interrupted checkout only as data",
    );
  });

  it("never executes the interrupted commit's validator", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'node "$RECOVERY_CONTROLLER" --validate-target-enabled image-gen --root-dir "$GITHUB_WORKSPACE"',
      "node scripts/validate-production-deployment.mjs --validate-target-enabled image-gen",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must keep all three recovery jobs independent, exact-source, and least-privileged",
    );
  });

  it("keeps every trusted-controller call explicitly bound to its data root", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '--validate-target-enabled image-gen --root-dir "$GITHUB_WORKSPACE"',
      "--validate-target-enabled image-gen",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must keep all three recovery jobs independent, exact-source, and least-privileged",
    );
  });

  it("treats an incompatible interrupted validator only as inert data", () => {
    const root = createRepositoryFixture();
    fs.writeFileSync(
      path.join(root, "scripts/validate-production-deployment.mjs"),
      'throw new Error("interrupted validator must never execute");\n',
    );

    expect(() => validateProductionRepository(root)).not.toThrow();
    const output = execFileSync(
      process.execPath,
      [
        path.join(repoRoot, "scripts/validate-production-deployment.mjs"),
        "--reviewed-scale-plan",
        "storage-proxy",
        "--root-dir",
        root,
      ],
      { encoding: "utf8" },
    );
    expect(JSON.parse(output)).toEqual([{ process: "app", count: 1 }]);
  });

  it("rejects fixed image-gen rollback counts that would recreate spare Machines", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'fly scale count "$count" --process-group "$process"',
      'fly scale count 2 --process-group app',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen rollback must derive scale from the reviewed manifest",
    );
  });

  it("derives every recovery scale count from the validated interrupted manifest", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'flyctl scale count "$count" --process-group "$process" --app leaderbot-fb-image-gen --yes',
      "flyctl scale count 2 --process-group app --app leaderbot-fb-image-gen --yes",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must fail closed on image-gen manifest, config, identity, and live-state drift before restoring",
    );
  });

  it("binds completion recovery to exactly one failed run attempt", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/recover-completed-production-deployment.yml",
      'if length==0 then null elif length==1 then .[0] else error("multiple production rollback plans") end',
      "if length>=1 then .[0] else null end",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must select at most one exact unexpired rollback plan",
    );
  });

  it("defines exactly one validated image-gen dispatch and suppresses the completion fallback after parent success", () => {
    const deployWorkflow = fs.readFileSync(
      path.join(repoRoot, ".github/workflows/deploy-production.yml"),
      "utf8",
    );
    const imageStart = deployWorkflow.indexOf("  queue-recovery-image-gen:");
    const imageEnd = deployWorkflow.indexOf(
      "  queue-recovery-storage-proxy:",
      imageStart,
    );
    expect(imageStart).toBeGreaterThanOrEqual(0);
    expect(imageEnd).toBeGreaterThan(imageStart);
    const imageDispatchJob = deployWorkflow.slice(imageStart, imageEnd);
    expect(
      imageDispatchJob.match(
        /\/actions\/workflows\/reconcile-production-deployment\.yml\/dispatches/g,
      ) ?? [],
    ).toHaveLength(1);
    expect(imageDispatchJob).toContain("inputs.target == 'image-gen'");
    expect(imageDispatchJob).toContain(
      "needs.deploy-image-gen.result == 'failure' || needs.deploy-image-gen.result == 'cancelled'",
    );
    expect(imageDispatchJob).toContain(
      '.status=="in_progress" and .head_branch=="main" and .head_sha==$sourceSha',
    );
    expect(imageDispatchJob).toContain(
      "[.artifacts[] | select(.expired==false and .name==$name)] | length==1",
    );

    const completionWorkflow = fs.readFileSync(
      path.join(
        repoRoot,
        ".github/workflows/recover-completed-production-deployment.yml",
      ),
      "utf8",
    );
    expect(
      completionWorkflow.match(
        /\/actions\/workflows\/reconcile-production-deployment\.yml\/dispatches/g,
      ) ?? [],
    ).toHaveLength(1);
    const parentSuccess = completionWorkflow.indexOf(
      'if test "$queue_result" = "success"; then',
    );
    const fallbackDispatch = completionWorkflow.indexOf(
      "/actions/workflows/reconcile-production-deployment.yml/dispatches",
    );
    expect(parentSuccess).toBeGreaterThanOrEqual(0);
    expect(fallbackDispatch).toBeGreaterThan(parentSuccess);
  });

  it.each([
    [
      '.status=="in_progress" and .head_branch=="main" and .head_sha==$sourceSha',
      '.status=="in_progress" and .head_branch=="release" and .head_sha==$sourceSha',
    ],
    ['.head_branch=="main" and .head_sha==$sourceSha', '.head_branch=="main"'],
    [
      '.event=="workflow_dispatch" and .path==".github/workflows/deploy-production.yml"',
      '.event=="workflow_dispatch" and .path==".github/workflows/untrusted.yml"',
    ],
    [
      "[.artifacts[] | select(.expired==false and .name==$name)] | length==1",
      "[.artifacts[] | select(.expired==false and .name==$name)] | length>=1",
    ],
  ])(
    "blocks parent dispatch when in-progress source metadata or artifact binding is untrusted %#",
    (before, after) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/deploy-production.yml",
        before,
        after,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        "must make one secretless exact-attempt gateway recovery dispatch only when its validated deploy job fails",
      );
    },
  );

  it.each([
    [
      '.status=="completed" and (.conclusion|IN("failure","cancelled","timed_out","action_required","stale","startup_failure")) and .head_branch=="main"',
      '.status=="completed" and .conclusion!="success" and .head_branch=="main"',
      "must remain a secretless exact-attempt selector with one protected recovery dispatch",
    ],
    [
      '.event=="workflow_dispatch" and .path==".github/workflows/deploy-production.yml"',
      '.event=="workflow_dispatch" and .path==".github/workflows/untrusted.yml"',
      "must remain a secretless exact-attempt selector with one protected recovery dispatch",
    ],
    [
      "[.artifacts[] | select(.expired==false and .name==$name)] | length==1",
      "[.artifacts[] | select(.expired==false and .name==$name)] | length>=1",
      "must revalidate exactly one target-bound rollback plan before dispatch",
    ],
  ])(
    "blocks completion dispatch when completed source metadata or artifact binding is untrusted %#",
    (before, after, expectedError) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/recover-completed-production-deployment.yml",
        before,
        after,
      );

      expect(() => validateProductionRepository(root)).toThrow(expectedError);
    },
  );

  it("treats zero completed-run rollback plans as a clean no-op", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/recover-completed-production-deployment.yml",
      'selected="$(jq -cr --argjson names',
      'selected="$(jq -cer --argjson names',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must allow zero matching artifacts to produce the explicit no-op null",
    );
  });

  it.each([
    [
      ".github/workflows/deploy-production.yml",
      "  queue-recovery-gateway:\n    name: Queue exact gateway recovery after failed deploy\n",
      "  queue-recovery-gateway:\n    name: Queue exact gateway recovery after failed deploy\n    secrets: inherit\n",
    ],
    [
      ".github/workflows/recover-completed-production-deployment.yml",
      "  dispatch-recovery:\n    name: Dispatch exact protected rollback after completion\n",
      "  dispatch-recovery:\n    name: Dispatch exact protected rollback after completion\n    secrets: inherit\n",
    ],
  ])(
    "does not let the production caller %s inherit secrets",
    (workflowPath, before, after) => {
      const root = createRepositoryFixture();
      replaceFixtureText(root, workflowPath, before, after);

      expect(() => validateProductionRepository(root)).toThrow(
        "production recovery dispatchers must never expose a reusable caller-secret boundary",
      );
    },
  );

  it("binds reconciliation to the canonical deploy workflow", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '.path==".github/workflows/deploy-production.yml"',
      '.path==".github/workflows/build-production-artifacts.yml"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind recovery to one exact completed failed canonical deploy attempt",
    );
  });

  it("allows recovery only after an explicit failed lifecycle state", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '(.conclusion|IN("failure","cancelled","timed_out","action_required","stale","startup_failure"))',
      '.conclusion!="success"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind recovery to one exact completed failed canonical deploy attempt",
    );
  });

  it("queues direct recovery behind the exact target lock", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "group: production-deploy-${{ inputs.target }}",
      "group: production-recovery-${{ inputs.target }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must queue every recovery behind the exact target deployment lock",
    );
  });

  it("retains every deployment, schema, cleanup, and recovery lock waiter", () => {
    for (const [workflowPath, expectedError, queueLine] of [
      [
        ".github/workflows/deploy-production.yml",
        "must serialize and retain every target deployment with its exact production lock",
      ],
      [
        ".github/workflows/image-gen-schema-transition.yml",
        "must retain every protected schema transition in the lock queue",
      ],
      [
        ".github/workflows/cleanup-image-gen-schema-probes.yml",
        "must retain independent cleanup in the shared lock queue",
        "      queue: max\n",
      ],
      [
        ".github/workflows/reconcile-production-deployment.yml",
        "must retain every protected recovery in the target lock queue",
      ],
    ]) {
      const root = createRepositoryFixture();
      replaceFixtureText(root, workflowPath, queueLine ?? "  queue: max\n", "");

      expect(() => validateProductionRepository(root)).toThrow(expectedError);
    }
  });

  it("binds every failed deploy dispatcher to its exact target", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "          RECOVERY_TARGET: image-gen\n",
      "          RECOVERY_TARGET: gateway\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must make one secretless exact-attempt image-gen recovery dispatch only when its validated deploy job fails",
    );
  });

  it("names every durable rollback plan with the exact run attempt", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "name: image-gen-rollback-${{ github.run_id }}-${{ github.run_attempt }}",
      "name: image-gen-rollback-${{ github.run_id }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must name the image-gen rollback plan with the exact run attempt",
    );
  });

  it("keeps dependency installation outside secret-bearing recovery steps", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          test -n "$FLY_API_TOKEN"',
      '          npm ci\n          test -n "$FLY_API_TOKEN"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must install dependencies before exposing a recovery credential",
    );
  });

  it("rejects recovery workflow code from every non-main ref", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          test "$GITHUB_REF" = "refs/heads/main"',
      "          true # unsafe non-main recovery",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject recovery workflow code from every non-main ref",
    );
  });

  it.each([
    ".github/workflows/reconcile-production-deployment.yml",
    ".github/workflows/recover-completed-production-deployment.yml",
  ])("rejects an extra push trigger on %s", (workflowPath) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      workflowPath,
      "on:\n",
      "on:\n  push:\n    branches: [main]\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      workflowPath.endsWith("reconcile-production-deployment.yml")
        ? "must keep all three recovery jobs independent, exact-source, and least-privileged"
        : "must remain a secretless exact-attempt selector with one protected recovery dispatch",
    );
  });

  it("binds every recovery successor to an exact approved source root", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "--prepare-successor-root storage-proxy",
      "--verify-settled-baseline storage-proxy",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate storage-proxy successors from their exact approved source",
    );
  });

  it("binds successor drift to its exact source SHA and current reviewed image", () => {
    for (const [needle, replacement] of [
      ['--expected-source-sha "$successor_sha"', "--output-json"],
      ["--require-current-reviewed-image", "--allow-reviewed-machine-images"],
    ]) {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/reconcile-production-deployment.yml",
        needle,
        replacement,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        "must validate gateway successors from their exact approved source with only metadata credentials",
      );
    }
  });

  it("rechecks an image-gen successor after schema compatibility proof and before mutation", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "      - name: Recheck image-gen successor before recovery mutation",
      "      - name: Recheck image-gen successor after recovery mutation",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate image-gen successors from their exact approved source",
    );
  });

  it("removes only exact release-command Machines after the second successor check", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "      - name: Remove exact image-gen recovery release-command Machines",
      "      - name: Remove unclassified image-gen Machines",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must remove only exact interrupted or captured-rollback release-command Machines",
    );
  });

  it("never destroys image-gen Machines without the exact two recovery tuples", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '--recovery-release-command-machines image-gen --interrupted-deployment-identity "$interrupted_identity" --captured-prior-identity "$prior_identity" --captured-prior-image "$rollback_image"',
      '--recovery-release-command-machines image-gen --interrupted-deployment-identity "$interrupted_identity" --captured-prior-identity "$prior_identity" --captured-prior-image "$unreviewed_image"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must revalidate and remove at most one exact release-command Machine per recovery tuple",
    );
  });

  it("polls validator-selected release Machines to absence after force-destroy", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'flyctl machine destroy --force --app leaderbot-fb-image-gen "$machine_id"',
      'echo "unsafe release Machine $machine_id"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must force-destroy only validator-selected image-gen release-command Machines",
    );
  });

  it("reselects safely when an auto-destroy wins the selector-to-destroy race", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'if ! flyctl machine destroy --force --app leaderbot-fb-image-gen "$machine_id"; then',
      'flyctl machine destroy --force --app leaderbot-fb-image-gen "$machine_id"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must revalidate and remove at most one exact release-command Machine per recovery tuple",
    );
  });

  it("never classifies a successor with a mutating recovery credential", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "FLY_API_TOKEN: ${{ secrets.FLY_RECOVERY_READONLY_TOKEN }}",
      "FLY_API_TOKEN: ${{ secrets.FLY_STORAGE_PROXY_RECOVERY_TOKEN }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate gateway successors from their exact approved source with only metadata credentials",
    );
  });

  it.each([
    ["gateway", "FLY_GATEWAY_RECOVERY_TOKEN"],
    ["image-gen", "FLY_IMAGE_GEN_RECOVERY_TOKEN"],
    ["storage-proxy", "FLY_STORAGE_PROXY_RECOVERY_TOKEN"],
  ])(
    "does not expose a GitHub credential to the %s mutation step",
    (target, token) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/reconcile-production-deployment.yml",
        `          FLY_API_TOKEN: \${{ secrets.${token} }}\n`,
        `          FLY_API_TOKEN: \${{ secrets.${token} }}\n          GITHUB_TOKEN: \${{ github.token }}\n`,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        target === "image-gen"
          ? "must revalidate and remove at most one exact release-command Machine per recovery tuple"
          : `must not expose GitHub credentials to the ${target} app-mutation step`,
      );
    },
  );

  it("never executes code fetched from a successor commit", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          health="$(mktemp)"',
      '          node "$successor_root/untrusted.mjs"\n          health="$(mktemp)"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate image-gen successors from their exact approved source with only metadata credentials",
    );
  });

  it("rejects stale live state before reconciliation overwrites it", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "--live image-gen --predeploy",
      "--live image-gen",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must fail closed on image-gen manifest, config, identity, and live-state drift before restoring",
    );
  });

  it("checks the captured manifest schema phase against rollback-image compatibility", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '--validate-reviewed-schema-phase image-gen "$rollback_image"',
      "true",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove the rollback image supports the exact captured manifest phase",
    );
  });

  it("binds recovery schema evidence to the exact interrupted manifest", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'test "$phase" = "$(jq -er \'.apps["image-gen"].databaseSchemaPhase\' deploy/production/apps.json)"',
      'test -n "$phase"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind rollback schema evidence to the interrupted deployment manifest",
    );
  });

  it("requires the image-gen rollback schema artifact before automatic recovery", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          test -f "$RUNNER_TEMP/leaderbot-recovery/rollback-schema-phase.txt"\n',
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require the immutable manifest-bound image-gen schema evidence",
    );
  });

  it("records image-gen schema compatibility in the durable rollback plan", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '          printf \'%s\\n\' "$rollback_schema_phase" > "$RUNNER_TEMP/leaderbot-release/rollback-schema-phase.txt"\n',
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must preserve the manifest-bound image-gen rollback schema phase",
    );
  });

  it("selects only the rollback artifact for the exact run attempt", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      'artifact_name="${REQUESTED_TARGET}-rollback-${RUN_ID}-${RUN_ATTEMPT}"',
      'artifact_name="${REQUESTED_TARGET}-rollback-${RUN_ID}"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind the rollback plan to the exact target and run attempt",
    );
  });

  it("allows mixed reviewed Machines only for a same-job partial rollback", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    expect(workflow).toContain("--allow-reviewed-machine-images");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(" --allow-reviewed-machine-images", ""),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must allow mixed Machines only for the exact same-attempt rollback state",
    );
  });

  it("allows scale-count drift only in the exact partial-rollback gate", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    expect(workflow).toContain("--allow-scale-count-drift");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(" --allow-scale-count-drift", ""),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind count-only recovery drift to the captured prior and interrupted identities",
    );
  });

  it.each([
    "IMAGE_GEN_DATABASE_RECOVERY_INSPECTION_URL",
    "DATABASE_URL",
    "FLY_DATABASE_RECOVERY_TOKEN",
    "flyctl proxy 13306:3306 private-ip",
    "mysql --execute SELECT",
    "node scripts/run-production-migrations.mjs",
  ])("denies automatic recovery database capability %s", (capability) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          rollback_image="$(cat "$RUNNER_TEMP/leaderbot-recovery/rollback-image.txt")"',
      `          ${capability}\n          rollback_image="$(cat "$RUNNER_TEMP/leaderbot-recovery/rollback-image.txt")"`,
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "automatic no-review recovery must have no SQL, database URL, tunnel, content-read, or database-volume capability",
    );
  });

  it.each(["true", "false", null])(
    "rejects caller-provided recovery capability with required=%s",
    (required) => {
      const root = createRepositoryFixture();
      const requiredLine =
        required === null ? "" : `        required: ${required}\n`;
      replaceFixtureText(
        root,
        ".github/workflows/reconcile-production-deployment.yml",
        "on:\n  workflow_dispatch:\n",
        `on:\n  workflow_call:\n    secrets:\n      CUSTOM_SUPPORT_TOKEN:\n${requiredLine}  workflow_dispatch:\n`,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        "must expose no reusable caller-secret boundary and may reference only the four exact environment-scoped",
      );
    },
  );

  it("rejects extra recovery secret references outside the exact environment allowlist", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "          GH_TOKEN: ${{ github.token }}\n",
      "          GH_TOKEN: ${{ github.token }}\n          CUSTOM_SUPPORT_TOKEN: ${{ secrets.CUSTOM_SUPPORT_TOKEN }}\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose no reusable caller-secret boundary and may reference only the four exact environment-scoped",
    );
  });

  it("rejects dynamic recovery-secret lookups that bypass the exact allowlist", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      "${{ secrets.FLY_GATEWAY_RECOVERY_TOKEN }}",
      "${{ secrets['FLY_GATEWAY_RECOVERY_TOKEN'] }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must expose no reusable caller-secret boundary and may reference only the four exact environment-scoped",
    );
  });

  it("does not use wall-clock guesses to decide whether recovery may overwrite", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '          source_sha="$(jq -er \'.head_sha\' <<<"$run")"',
      '          source_sha="$(jq -er \'.head_sha\' <<<"$run")"\n          RUN_COMPLETED_AT="$GITHUB_RUN_STARTED_AT"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must keep all three recovery jobs independent, exact-source, and least-privileged",
    );
  });

  it("uses only the explicit test bootstrap for MySQL integration CI", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/image-gen-ci.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "pnpm run db:migrate:test-bootstrap",
        "pnpm run db:migrate",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must enforce the staged schema artifact contract",
    );
  });

  it("requires server lint in image-gen CI", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      "          pnpm run lint:server\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must enforce the staged schema artifact contract",
    );
  });

  it("proves the image-gen runtime contains the bounded timeout command", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      'docker run --rm "$image" timeout -k 1s 1s true',
      'docker run --rm "$image" true',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen CI must enforce the staged schema artifact contract",
    );
  });

  it("proves bounded timeout availability for both trusted artifact kinds", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      'docker run --rm "$ARTIFACT_IMAGE" timeout -k 1s 1s true',
      'docker run --rm "$ARTIFACT_IMAGE" true',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must prove bounded timeout availability for both image-gen artifact kinds",
    );
  });

  it("pins every CI MySQL service to the exact reviewed patch digest", () => {
    for (const [workflowPath, expectedError] of [
      [
        ".github/workflows/image-gen-ci.yml",
        "image-gen CI must use the exact reviewed MySQL service digest",
      ],
      [
        ".github/workflows/image-gen-migration-smoke.yml",
        "image-gen CI must use the exact reviewed MySQL service digest",
      ],
      [
        ".github/workflows/build-production-artifacts.yml",
        "must use the exact reviewed MySQL service digest",
      ],
    ]) {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        workflowPath,
        "image: mysql:8.4.11@sha256:1d6b6a8fcee8ff758ff151d017f5203cd06792a0e698f0a593c9dfcb14609cf0",
        "image: mysql:8.4",
      );

      expect(() => validateProductionRepository(root)).toThrow(expectedError);
    }
  });

  it.each([
    [
      ".github/workflows/image-gen-ci.yml",
      `redis:7-alpine@sha256:${"0".repeat(64)}`,
    ],
  ])(
    "pins the Redis service in %s to the shared reviewed digest",
    (workflowPath, replacement) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        workflowPath,
        "redis:7-alpine@sha256:ff02b58f971e7d7d156a1267e283fcbbeee91773b6aa36c49dac28ecfe28eadf",
        replacement,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        "must use the same exact reviewed immutable Redis service digest",
      );
    },
  );

  it("forbids direct GitHub expressions inside image CI run blocks", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      "          pnpm run lint:server\n",
      '          pnpm run lint:server "${{ github.sha }}"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pass GitHub expressions through step env",
    );
  });

  it("refuses the pre-credit schema with an unprivileged runtime user", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "DATABASE_URL=mysql://runtime_expand:runtime_expand@127.0.0.1:3306/leaderbot_artifact_expand",
      "DATABASE_URL=mysql://root:root@127.0.0.1:3306/leaderbot_artifact_expand",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not verify a production artifact with privileged root credentials",
    );
  });

  it("limits artifact fixture users to runtime DML grants", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "GRANT SELECT, INSERT, UPDATE, DELETE ON leaderbot_artifact_expand.*",
      "GRANT ALL PRIVILEGES ON leaderbot_artifact_expand.*",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must give the expand-schema verification principal only runtime DML grants",
    );
  });

  it("rejects an extra privileged grant beside the DML fixture grants", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/build-production-artifacts.yml",
      "GRANT SELECT, INSERT, UPDATE, DELETE ON leaderbot_artifact_expand.* TO 'runtime_expand'@'%'",
      "GRANT SELECT, INSERT, UPDATE, DELETE ON leaderbot_artifact_expand.* TO 'runtime_expand'@'%'; GRANT CREATE ON leaderbot_artifact_expand.* TO 'runtime_expand'@'%'",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "fixture principals must have only their exact runtime DML grants",
    );
  });

  it("forbids an implicit production migration apply default", () => {
    const root = createRepositoryFixture();
    const runnerPath = path.join(
      root,
      "apps/image-gen/scripts/run-production-migrations.mjs",
    );
    const runner = fs.readFileSync(runnerPath, "utf8");
    fs.writeFileSync(
      runnerPath,
      runner.replace(
        "const migrationMode = configuredMode;",
        'const migrationMode = configuredMode || "apply";',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require one explicit staged mode",
    );
  });

  it("records one exact schema range for every reviewed image-gen artifact", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const image = manifest.apps["image-gen"].reviewedImage;

    expect(
      getReviewedArtifactSchemaSupport("image-gen", image, repoRoot),
    ).toEqual({
      minimum: "0018_credit_checkout_reservation",
      maximum: "0018_credit_checkout_reservation",
      phases: ["0018_credit_checkout_reservation"],
    });
    expect(() =>
      getReviewedArtifactSchemaSupport(
        "image-gen",
        manifest.apps["image-gen"].databaseSchemaTransition.bridgeImage,
        repoRoot,
      ),
    ).toThrow("image-gen image is not in the reviewed production allowlist");
  });

  it("validates schema compatibility for current and rollback images", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const app = manifest.apps["image-gen"];

    expect(
      validateReviewedArtifactSchemaPhase(
        "image-gen",
        app.reviewedImage,
        app.databaseSchemaPhase,
        repoRoot,
      ),
    ).toBe(app.databaseSchemaPhase);
    for (const phase of ["0016_expand", "0017_credit_wallet_expand"]) {
      expect(() =>
        validateReviewedArtifactSchemaPhase(
          "image-gen",
          app.reviewedImage,
          phase,
          repoRoot,
        ),
      ).toThrow(`does not support database phase ${phase}`);
    }
    expect(
      validateReviewedArtifactSchemaPhase(
        "image-gen",
        app.reviewedRollbackImages[0],
        app.databaseSchemaPhase,
        repoRoot,
      ),
    ).toBe(app.databaseSchemaPhase);
    expect(() =>
      validateReviewedArtifactSchemaPhase(
        "image-gen",
        app.reviewedImage,
        "0015_base",
        repoRoot,
      ),
    ).toThrow("does not support database phase 0015_base");
  });

  it("rejects an image-gen artifact that cannot run on the declared database phase", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const imageGen = manifest.apps["image-gen"];
    imageGen.databaseSchemaPhase = "0015_base";
    imageGen.databaseSchemaTransition.state = "expand_pending";
    imageGen.reviewedImageSchemaPhases = ["0016_expand"];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen image does not support database phase 0015_base",
    );
  });

  it("rejects a non-contiguous image-gen schema range", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["image-gen"].reviewedImageSchemaPhases = [
      "0015_base",
      "0017_contract",
    ];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen image schema phases must be one ordered contiguous range",
    );
  });

  it("requires every image-gen rollback to have schema compatibility metadata", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["image-gen"].reviewedRollbackImageSchemaPhases = {};
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "schema compatibility must cover exactly every reviewed rollback image",
    );
  });

  it("rejects the retired legacy 0017 contract schema", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const imageGen = manifest.apps["image-gen"];
    imageGen.databaseSchemaPhase = "0017_contract";
    imageGen.reviewedImageSchemaPhases = [
      "0015_base",
      "0016_expand",
      "0017_contract",
    ];
    for (const image of imageGen.reviewedRollbackImages) {
      imageGen.reviewedRollbackImageSchemaPhases[image] = [
        "0015_base",
        "0016_expand",
        "0017_contract",
      ];
    }
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen legacy 0017 contract is retired and unsupported",
    );
  });

  it("pins the recovery database name and isolated probe size", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["image-gen"].databaseRecovery.databaseName = "mysql";
    manifest.apps["image-gen"].databaseRecovery.probeVmMemoryMb = 256;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin its encrypted MySQL snapshot/restore contract",
    );
  });

  it("rejects the retired self-attested contract gate", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["image-gen"].contractWriterSourceCommit = "a".repeat(40);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "must not expose the retired self-attested contract gate",
    );
  });

  it("forbids direct production schema-apply package scripts", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "apps/image-gen/package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["db:migrate:expand"] =
      "LEADERBOT_PRODUCTION_MIGRATION_MODE=apply-expand node scripts/run-production-migrations.mjs";
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "must not expose direct production schema-apply scripts",
    );
  });

  it("rejects the retired image-price setting in production", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        'OPENAI_IMAGE_MAX_RETRIES = "0"',
        'OPENAI_IMAGE_MAX_RETRIES = "0"\nOPENAI_IMAGE_ESTIMATED_COST_USD = "1"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must not configure retired image setting OPENAI_IMAGE_ESTIMATED_COST_USD",
    );
  });

  it("requires atomic paid-image spend admission before provider transport", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/server/_core/imageService.ts",
      "await admitMessengerProviderSpend({",
      "await Promise.resolve({",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "imageService.ts must atomically admit priced paid-image attempts before provider transport",
    );
  });

  it("pins the reviewed paid-image provider maximum in production config", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  MESSENGER_PAID_IMAGE_PROVIDER_MAX_COST_USD = "1.00"\n',
      '  MESSENGER_PAID_IMAGE_PROVIDER_MAX_COST_USD = "0.50"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "apps/image-gen/fly.toml must set MESSENGER_PAID_IMAGE_PROVIDER_MAX_COST_USD=1.00",
    );
  });

  it("requires the trusted image storage public origin", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  PUBLIC_BASE_URL = "https://pub-7e5beae089c4457a89cb65cf300daf75.r2.dev"\n',
      '  PUBLIC_BASE_URL = "https://leaderbot-storage-proxy.fly.dev"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "apps/image-gen/fly.toml must set PUBLIC_BASE_URL=https://pub-7e5beae089c4457a89cb65cf300daf75.r2.dev",
    );
  });

  it("requires a versioned paid-credit HMAC key label", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  CREDIT_CHECKOUT_HMAC_ACTIVE_KEY_ID = "k1"\n',
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "apps/image-gen/fly.toml must set a canonical CREDIT_CHECKOUT_HMAC_ACTIVE_KEY_ID",
    );
  });

  it("keeps activation gated, without requiring tester registration", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  MESSENGER_PAID_CREDITS_ENABLED = "false"\n  MOLLIE_CREDIT_CHECKOUT_ENABLED = "false"\n',
      '  MESSENGER_PAID_CREDITS_ENABLED = "true"\n  MOLLIE_CREDIT_CHECKOUT_ENABLED = "true"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "credit exposure requires an explicit bounded Test activation contract",
    );
  });

  it("accepts the reviewed bounded Test desired configuration with its prepared rollback", () => {
    const root = createRepositoryFixture({ boundedTest: true });
    expect(() => validateProductionRepository(root)).not.toThrow();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    expect(
      manifest.apps["image-gen"].creditTestActivation.operator,
    ).toMatchObject({
      requestId: "8a62f93d-e092-4dd8-82ca-9e77bdd89d54",
      previousEpoch: 1,
      epoch: 2,
    });
  });

  it.each([
    undefined,
    null,
    [],
    { operatorImage: "latest" },
    { operatorImage: "registry.fly.io/another-app@sha256:" + "a".repeat(64) },
    { artifactSourceSha: ["a".repeat(40)] },
    { runtimeImage: "registry.fly.io/leaderbot-fb-image-gen:latest" },
    { deploymentIdentity: "unverified" },
    { requestId: "not-a-uuid" },
    { requestId: undefined },
    { previousEpoch: undefined },
    { previousEpoch: "1" },
    { previousEpoch: 3 },
    { epoch: undefined },
    { epoch: "2" },
    { epoch: 4 },
    { verified: true },
  ])(
    "rejects missing or malformed original operator identity: %j",
    (mutation) => {
      const root = createRepositoryFixture({ boundedTest: true });
      const file = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
      const request = manifest.apps["image-gen"].creditTestActivation;
      request.operator =
        mutation && !Array.isArray(mutation)
          ? { ...request.operator, ...mutation }
          : mutation;
      fs.writeFileSync(file, JSON.stringify(manifest));
      expect(() => validateProductionRepository(root)).toThrow(
        mutation === undefined
          ? "image-gen bounded Test activation must bind the completed restricted runtime and a distinct obsolete principal"
          : "image-gen bounded Test activation must retain exact original operator and predecessor identities",
      );
    },
  );

  it.each([
    "activation.requestId !== input.requestId",
    "activation.previousEpoch !== 1",
    "activation.epoch !== 2",
    "input.expectedEpoch !== activation.previousEpoch",
  ])("requires the initial operator request fence: %s", (guard) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "scripts/image-gen-test-payment-operator.mjs",
      guard,
      "false",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "Test payment operator controller must retain run, artifact, exact target, result and cleanup verification",
    );
  });

  it("does not silently broaden a partial older tester restriction", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  MESSENGER_PAID_CREDITS_ENABLED = "false"\n  MOLLIE_CREDIT_CHECKOUT_ENABLED = "false"\n',
      '  MESSENGER_PAID_CREDITS_ENABLED = "true"\n  MOLLIE_CREDIT_CHECKOUT_ENABLED = "true"\n',
    );
    replaceFixtureText(
      root,
      "apps/image-gen/fly.toml",
      '  MOLLIE_CREDIT_TEST_CHANNEL_CONNECTION_ID = ""',
      '  MOLLIE_CREDIT_TEST_CHANNEL_CONNECTION_ID = "8"',
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must not contain a partial or malformed legacy tester pin",
    );
  });

  it("rejects removal of the fresh Test-proof consumption before deployment", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "run: node scripts/image-gen-credit-test-proof.mjs consume",
      "run: true",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must require protected proof only for the explicit bounded Test request",
    );
  });

  it.each([
    [
      "activation = await inspectCommittedTestPaymentActivation(session, {",
      "activation = await inspectAnotherState(session, {",
    ],
    ["workspaceId: 1,", "workspaceId: 2,"],
    ["    activation,\n    checkedAt:", "    checkedAt:"],
  ])(
    "requires the committed Test operator audit in the collected proof: %s",
    (before, after) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        "scripts/image-gen-credit-test-proof.mjs",
        before,
        after,
      );
      expect(() => validateProductionRepository(root)).toThrow(
        "image-gen must collect the original committed Test activation audit for workspace 1 before deployment",
      );
    },
  );

  it("rejects privileged Test proof on ordinary dark deployments", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      - name: Produce fresh bounded Test database and runtime proof\n        if: steps.credit-test-request.outputs.active == 'true'",
      "      - name: Produce fresh bounded Test database and runtime proof\n        if: always()",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must require protected proof only for the explicit bounded Test request",
    );
  });

  it("requires the existing provisioner for conditional Test inspection", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "          DATABASE_PROVISIONER_URL: ${{ secrets.IMAGE_GEN_DATABASE_PROVISIONER_URL }}\n",
      "",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must require protected proof only for the explicit bounded Test request",
    );
  });

  it.each([
    ["missing install", "run: true"],
    [
      "unpinned install",
      "run: pnpm --dir apps/image-gen install --prod --ignore-scripts",
    ],
    [
      "lifecycle scripts",
      "run: pnpm --dir apps/image-gen install --prod --frozen-lockfile",
    ],
  ])("rejects %s in the Test inspection job", (_name, replacement) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "run: pnpm --dir apps/image-gen install --prod --frozen-lockfile --ignore-scripts",
      replacement,
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must prepare locked Test inspection dependencies without credentials before proof in the deployment job",
    );
  });

  it("rejects exposing the provisioner to the deployment command", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      - name: Deploy reviewed image-gen config\n        id: deploy\n        timeout-minutes: 35\n        env:\n",
      "      - name: Deploy reviewed image-gen config\n        id: deploy\n        timeout-minutes: 35\n        env:\n          DATABASE_PROVISIONER_URL: ${{ secrets.IMAGE_GEN_DATABASE_PROVISIONER_URL }}\n",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must expose the provisioner only to the two conditional Test-proof steps",
    );
  });

  it("rejects exposing the audit token to the deployment command", () => {
    const root = createRepositoryFixture();
    const deployEnv =
      "      - name: Deploy reviewed image-gen config\n        id: deploy\n        timeout-minutes: 35\n        env:\n";
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      deployEnv,
      deployEnv + "          AUDIT: ${{ secrets.fly_database_audit_token }}\n",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "only to the two conditional Test-proof steps",
    );
  });

  it.each([
    "secrets.FLY_DATABASE_AUDIT_TOKEN",
    "secrets.FLY_DATABASE_MIGRATION_TOKEN || secrets.FLY_DATABASE_AUDIT_TOKEN",
  ])("rejects a changed database credential choice in a release proof (%s)", (replacement) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "secrets.FLY_DATABASE_AUDIT_TOKEN || secrets.FLY_DATABASE_MIGRATION_TOKEN",
      replacement,
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must require protected proof only for the explicit bounded Test request",
    );
  });

  it("rejects bypassing the credential-free activation request reader", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "run: node scripts/image-gen-credit-test-proof.mjs request",
      "run: true",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must read the explicit Test request without credentials or conditional skipping",
    );
  });

  it("rejects removing the live exposure guard from principal unlock", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/cleanup-image-gen-runtime-principals.yml",
      "run: node scripts/image-gen-credit-test-proof.mjs guard-unlock",
      "run: true",
    );
    expect(() => validateProductionRepository(root)).toThrow(
      "must guard unlock against reviewed and live Test exposure",
    );
  });

  it("requires a bounded graceful image-worker shutdown window", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace("kill_timeout = 300", "kill_timeout = 5"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must give image workers a 300s graceful SIGTERM drain",
    );
  });

  it("keeps the bridge release on v1 writes", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v1"',
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v2"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must set MESSENGER_GENERATION_QUEUE_WRITE_VERSION=v1",
    );
  });

  it("blocks v2 writes while any reviewed rollback image is v1-only", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app: imageGen, bridgeImage } = stageImageGenBridge(manifest);
    imageGen.generationQueueWriteVersion = "v2";
    imageGen.generationQueueV2ReaderImages = [bridgeImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v1"',
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v2"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "cannot write v2 while a reviewed rollback image lacks the v2 queue reader",
    );
  });

  it("allows v2 only when every deploy and rollback image can read it", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const {
      app: imageGen,
      bridgeImage,
      legacyImage,
    } = stageImageGenBridge(manifest);
    imageGen.generationQueueWriteVersion = "v2";
    imageGen.generationQueueV2ReaderImages = [bridgeImage, legacyImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v1"',
        'MESSENGER_GENERATION_QUEUE_WRITE_VERSION = "v2"',
      ),
    );

    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
  });

  it("rejects duplicate deploy entry points", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["gateway:deploy"] = "fly deploy";
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "Remove duplicate or multi-app deploy script",
    );
  });

  it("requires liveness routing", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace('path = "/healthz"', 'path = "/readyz"'),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must define a /healthz service check",
    );
  });

  it("requires image-gen traffic readiness routing", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace('path = "/readyz"', 'path = "/healthz"'),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must define exactly the canonical /healthz and /readyz service checks",
    );
  });

  it("rejects an extra image-gen service check", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "apps/image-gen/fly.toml");
    fs.appendFileSync(
      configPath,
      [
        "",
        "[[http_service.checks]]",
        'interval = "15s"',
        'timeout = "5s"',
        'grace_period = "45s"',
        'method = "GET"',
        'path = "/extra"',
        "",
      ].join("\n"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must define exactly the canonical /healthz and /readyz service checks",
    );
  });

  it("requires separate external readiness monitoring", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/production-uptime.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(workflowPath, workflow.replaceAll("/readyz", "/healthz"));

    expect(() => validateProductionRepository(root)).toThrow(
      "must monitor /readyz",
    );
  });

  it("rejects production workflows that can create detached Machines", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    fs.appendFileSync(workflowPath, "\n# fly machine run unsafe-image\n");

    expect(() => validateProductionRepository(root)).toThrow(
      "must not create detached Machines",
    );
  });

  it("requires an immutable reviewed image while source deploys are blocked", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.apps["image-gen"].reviewedImage;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin its reviewed immutable production image",
    );
  });

  it("accepts only explicitly reviewed image-gen rollback digests", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );

    expect(
      validateReviewedRollbackImage(
        "image-gen",
        manifest.apps["image-gen"].reviewedRollbackImages[0],
        repoRoot,
      ),
    ).toBe(manifest.apps["image-gen"].reviewedRollbackImages[0]);

    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const reviewedManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { bridgeImage, legacyImage, sourceCommit } =
      stageImageGenBridge(reviewedManifest);
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(reviewedManifest, null, 2)}\n`,
    );
    expect(validateReviewedRollbackImage("image-gen", legacyImage, root)).toBe(
      legacyImage,
    );
    expect(
      getReviewedArtifactSourceCommit("image-gen", bridgeImage, root),
    ).toBe(sourceCommit);
    expect(() =>
      validateReviewedRollbackImage(
        "image-gen",
        "registry.fly.io/leaderbot-fb-image-gen@sha256:0bdf169a494b57085ac51537aca7db03e9890cbadd46d7604933fde7df946b91",
        repoRoot,
      ),
    ).toThrow("not in the reviewed production allowlist");
  });

  it("resolves only the hash-reviewed rollback config for an allowlisted image", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app, legacyImage: image } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(getReviewedRollbackConfig("image-gen", image, root)).toBe(
      app.reviewedRollbackConfigs[image].path,
    );
  });

  it("resolves the identity-bound predecessor config for a config-only transition", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const app = manifest.apps["image-gen"];
    const predecessor = app.reviewedSettledPredecessor;

    expect(
      getReviewedRestoreConfig(
        "image-gen",
        predecessor.image,
        predecessor.identity,
        repoRoot,
      ),
    ).toBe(predecessor.path);
  });

  it("does not reuse a predecessor config for another identity", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;

    expect(() =>
      getReviewedRestoreConfig(
        "image-gen",
        predecessor.image,
        "deploy-999-1",
        repoRoot,
      ),
    ).toThrow("current image lacks an exact identity-bound restore config");
  });

  it("keeps the reviewed rollback config path for an older image", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { app, legacyImage: image } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(
      getReviewedRestoreConfig("image-gen", image, "deploy-999-1", root),
    ).toBe(app.reviewedRollbackConfigs[image].path);
  });

  it("rejects a rollback config whose bytes no longer match review", () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const app = manifest.apps["storage-proxy"];
    const image = app.reviewedRollbackImages[0];
    const configPath = path.join(root, app.reviewedRollbackConfigs[image].path);
    fs.appendFileSync(configPath, "\n# unreviewed drift\n");

    expect(() =>
      getReviewedRollbackConfig("storage-proxy", image, root),
    ).toThrow("reviewed rollback config hash does not match the manifest");
  });

  it("rejects rollback config paths outside the reviewed config directory", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const app = manifest.apps["image-gen"];
    const image = app.reviewedRollbackImages[0];
    app.reviewedRollbackConfigs[image].path = "../unreviewed.toml";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => getReviewedRollbackConfig("image-gen", image, root)).toThrow(
      "has an unsafe reviewed rollback config record",
    );
  });

  it("requires rollback configs to cover exactly the image allowlist", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const app = manifest.apps["image-gen"];
    delete app.reviewedRollbackConfigs[app.reviewedRollbackImages[0]];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "reviewed rollback configs must cover exactly every allowlisted rollback image",
    );
  });

  it("requires every exact-source main CI workflow to be green", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const reviewedManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const sourceCommit = "c".repeat(40);
    const { bridgeImage: reviewedImage } = stageImageGenBridge(
      reviewedManifest,
      sourceCommit,
    );
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(reviewedManifest, null, 2)}\n`,
    );

    const requestedWorkflows = [];
    const fetchImpl = async (url) => {
      const parsed = new URL(url);
      const workflow = decodeURIComponent(
        parsed.pathname.split("/workflows/")[1].split("/runs")[0],
      );
      requestedWorkflows.push(workflow);
      expect(parsed.searchParams.get("head_sha")).toBe(sourceCommit);
      expect(parsed.searchParams.get("event")).toBe("push");
      expect(parsed.searchParams.get("status")).toBe("success");
      return {
        ok: true,
        async json() {
          return {
            workflow_runs: [
              {
                head_sha: sourceCommit,
                head_branch: "main",
                event: "push",
                status: "completed",
                conclusion: "success",
                path: `.github/workflows/${workflow}`,
              },
            ],
          };
        },
      };
    };

    await expect(
      verifyReviewedArtifactCi("image-gen", reviewedImage, {
        fetchImpl,
        repository: "owner/repo",
        token: "test-token",
        rootDir: root,
      }),
    ).resolves.toEqual({
      sourceCommit,
      workflows: [
        "main.yml",
        "image-gen-ci.yml",
        "image-gen-migration-smoke.yml",
      ],
    });
    expect(requestedWorkflows.sort()).toEqual([
      "image-gen-ci.yml",
      "image-gen-migration-smoke.yml",
      "main.yml",
    ]);
  });

  it("fails closed when an exact-source CI workflow is missing", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const reviewedManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const sourceCommit = "d".repeat(40);
    const { bridgeImage: reviewedImage } = stageImageGenBridge(
      reviewedManifest,
      sourceCommit,
    );
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(reviewedManifest, null, 2)}\n`,
    );

    await expect(
      verifyReviewedArtifactCi("image-gen", reviewedImage, {
        fetchImpl: async () => ({
          ok: true,
          async json() {
            return { workflow_runs: [] };
          },
        }),
        repository: "owner/repo",
        token: "test-token",
        rootDir: root,
      }),
    ).rejects.toThrow("has no successful main push run");
  });

  it("accepts only the exact GitHub workflow path for source CI", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const reviewedManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const sourceCommit = "e".repeat(40);
    const { bridgeImage } = stageImageGenBridge(reviewedManifest, sourceCommit);
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(reviewedManifest, null, 2)}\n`,
    );

    await expect(
      verifyReviewedArtifactCi("image-gen", bridgeImage, {
        fetchImpl: async (url) => {
          const workflow = decodeURIComponent(
            new URL(url).pathname.split("/workflows/")[1].split("/runs")[0],
          );
          return {
            ok: true,
            async json() {
              return {
                workflow_runs: [
                  {
                    head_sha: sourceCommit,
                    head_branch: "main",
                    event: "push",
                    status: "completed",
                    conclusion: "success",
                    path: `.github/workflows/${workflow}@main`,
                  },
                ],
              };
            },
          };
        },
        repository: "owner/repo",
        token: "test-token",
        rootDir: root,
      }),
    ).rejects.toThrow("has no successful main push run");
  });

  it("admits only the exact deployed storage runtime", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;

    expect(
      validateReviewedImage("storage-proxy", reviewedImage, repoRoot),
    ).toBe(reviewedImage);
    expect(reviewedImage).toBe(
      "registry.fly.io/leaderbot-storage-proxy@sha256:27dd75daaa30dac5a279fc097a57c14133efb419cbdbbd1fdefba26a21ffeace",
    );
    expect(manifest.apps["storage-proxy"].reviewedArtifactKind).toBe("runtime");
    expect(manifest.apps["storage-proxy"].artifactTransition.state).toBe(
      "runtime_deployed",
    );
    expect(manifest.apps["storage-proxy"].reviewedSourceCommit).toBe(
      "cf099e654d289186416b00500cb8f975cbdd906b",
    );

    expect(() =>
      validateReviewedImage(
        "storage-proxy",
        "registry.fly.io/leaderbot-storage-proxy@sha256:a6bb22fcdbdfa6cc211afabfae86cc2423f501e589113f2f0a7e32db0f22083d",
        repoRoot,
      ),
    ).toThrow("must exactly match the reviewed manifest digest");

    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const reviewedManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { runtimeImage } = stageStorageProxyRuntime(reviewedManifest);
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(reviewedManifest, null, 2)}\n`,
    );
    expect(validateReviewedImage("storage-proxy", runtimeImage, root)).toBe(
      runtimeImage,
    );
    expect(() =>
      validateReviewedImage(
        "storage-proxy",
        "registry.fly.io/leaderbot-storage-proxy@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        repoRoot,
      ),
    ).toThrow("must exactly match the reviewed manifest digest");
  });

  it("requires storage-proxy to retain a reviewed rollback digest", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["storage-proxy"].reviewedRollbackImages = [];
    manifest.apps["storage-proxy"].reviewedRollbackArtifactKinds = {};
    manifest.apps["storage-proxy"].reviewedRollbackConfigs = {};
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy must retain an independently reviewed rollback image",
    );
  });

  it("rejects an arbitrary gateway rollback digest", () => {
    expect(() =>
      validateReviewedRollbackImage(
        "gateway",
        "registry.fly.io/leaderbot-openclaw-gateway@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        repoRoot,
      ),
    ).toThrow("not in the reviewed production allowlist");
  });

  it("requires explicit rollback allowlists for every production app", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.apps.gateway.reviewedRollbackImages;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway must define reviewedRollbackImages",
    );
  });

  it("blocks the gateway while keeping a reviewed image-gen bridge and storage runtime enabled", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateDeploymentEnabled("gateway", root)).toThrow(
      "gateway production deployment is blocked",
    );
    expect(
      validateDeploymentEnabled("image-gen", root).reviewedArtifactKind,
    ).toBe("migration-bridge");
    expect(
      validateDeploymentEnabled("storage-proxy", root).reviewedArtifactKind,
    ).toBe("runtime");
  });

  it("refuses to enable the stateful gateway even without a rollback digest", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.deploymentEnabled = true;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway must remain deployment-disabled",
    );
  });

  it("keeps the gateway blocked even when a rollback digest is present", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.deploymentEnabled = true;
    manifest.apps.gateway.reviewedRollbackImages = [
      "registry.fly.io/leaderbot-openclaw-gateway@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway must remain deployment-disabled",
    );
    expect(() => validateDeploymentEnabled("gateway", root)).toThrow(
      "gateway production deployment is blocked",
    );
  });

  it.each([
    ["machineId", "wrong-machine"],
    ["deploymentIdentity", "unreviewed-label"],
    ["image", "registry.fly.io/leaderbot-openclaw-gateway:mutable"],
    ["volumeId", "vol_wrong"],
    ["mountPath", "/wrong"],
    ["region", "ord"],
    ["encrypted", false],
  ])("rejects an unreviewed gateway baseline %s", (field, value) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.stateRebaseline.baseline[field] = value;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway rebaseline must bind the exact live Machine and encrypted volume tuple",
    );
  });

  it("keeps all gateway configuration hashes unresolved together before rehearsal", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.stateRebaseline.baseline.configIdentity.flyConfigSha256 =
      "a".repeat(64);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway awaiting-rehearsal configuration hashes must remain unresolved together",
    );
  });

  it.each([
    ["builderWorkflow", ".github/workflows/untrusted.yml"],
    ["predicateType", "https://example.invalid/untrusted"],
    ["sourceCommit", "not-a-git-sha"],
    ["attestationBundleSha256", "not-a-sha"],
  ])("rejects wrong gateway artifact provenance in %s", (field, value) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageSettledGatewayRebaseline(manifest);
    contract.reviewedArtifact[field] = value;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway reviewed artifact lacks exact trusted provenance",
    );
  });

  it.each([
    "startupPassed",
    "tenantIsolationPassed",
    "rollbackPassed",
    "metadataOnlyEvidence",
  ])("requires the gateway rehearsal check %s", (check) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageSettledGatewayRebaseline(manifest);
    contract.rehearsal.checks[check] = false;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway rehearsal lacks complete exact metadata-only evidence",
    );
  });

  it("rejects a rehearsed gateway contract with an unresolved configuration hash", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageSettledGatewayRebaseline(manifest);
    contract.state = "rehearsed";
    contract.baseline.configIdentity.generatedConfigSha256 = null;
    contract.recovery = {
      state: "unreviewed",
      identity: null,
      image: null,
      sourceCommit: null,
      configSha256: null,
    };
    contract.successor = structuredClone(contract.recovery);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway rebaseline needs all exact configuration hashes before rehearsal can pass",
    );
  });

  it.each(["recovery", "successor"])(
    "rejects an unreviewed gateway %s from a settled contract",
    (transition) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const contract = stageSettledGatewayRebaseline(manifest);
      contract[transition] = {
        state: "unreviewed",
        identity: null,
        image: null,
        sourceCommit: null,
        configSha256: null,
      };
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      expect(() => validateProductionRepository(root)).toThrow(
        `gateway ${transition} lacks an exact reviewed identity and provenance`,
      );
    },
  );

  it("rejects a successor that does not match the reviewed gateway artifact", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageSettledGatewayRebaseline(manifest);
    contract.successor.sourceCommit = "b".repeat(40);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway successor must match the exact reviewed rollout artifact",
    );
  });

  it("keeps gateway quota enforcement disabled throughout the preparatory rebaseline", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.stateRebaseline.enforcementEnabled = true;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway quota enforcement must remain disabled throughout the preparatory rebaseline",
    );
  });

  it("rejects customer AI answer enforcement on the personal gateway", () => {
    const root = createRepositoryFixture();
    const configPath = path.join(root, "fly.toml");
    const config = fs.readFileSync(configPath, "utf8");
    fs.writeFileSync(
      configPath,
      config.replace(
        '[env]\nNODE_ENV = "production"',
        '[env]\nLEADERBOT_AI_ANSWER_ENFORCEMENT_ENABLED = "true"\nNODE_ENV = "production"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "personal gateway must select the pinned full runtime without customer AI answer enforcement",
    );
  });

  it("accepts only the fully bound approved state before the protected rehearsal", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    stageGatewayRehearsalApproved(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
    expect(() => validateDeploymentEnabled("gateway", root)).toThrow(
      "gateway production deployment is blocked",
    );
  });

  it("rejects a forged jump from approved inputs to rehearsed without evidence", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageGatewayRehearsalApproved(manifest);
    contract.state = "rehearsed";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway rehearsal lacks complete exact metadata-only evidence",
    );
  });

  it("rejects rehearsal evidence before the contract is in the approved start state", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const contract = stageSettledGatewayRebaseline(manifest);
    contract.state = "rehearsal_approved";
    contract.recovery = {
      state: "unreviewed",
      identity: null,
      image: null,
      sourceCommit: null,
      configSha256: null,
    };
    contract.successor = structuredClone(contract.recovery);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway rehearsal evidence must remain pending until the protected rehearsal completes",
    );
  });

  it.each([
    ["automaticDeletionAllowed", true],
    ["preserveUnlistedMachines", false],
    ["preserveUnlistedVolumes", false],
  ])(
    "never permits gateway historical resource drift in %s",
    (field, value) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      manifest.apps.gateway.stateRebaseline.historicalResources[field] = value;
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      expect(() => validateProductionRepository(root)).toThrow(
        "gateway state rebaseline must never auto-delete historical Machines or volumes",
      );
    },
  );

  it("accepts a structurally complete settled gateway contract while keeping deployment blocked", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    stageSettledGatewayRebaseline(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
    expect(() => validateDeploymentEnabled("gateway", root)).toThrow(
      "gateway production deployment is blocked",
    );
  });

  it("requires an explicit allowed Meta field set", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    delete manifest.meta.page.allowedFields;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "page must define explicit allowed Meta fields",
    );
  });

  it("rejects mutable deployment tags even when they are allowlisted", () => {
    const root = createRepositoryFixture();
    const rollbackImage =
      "registry.fly.io/leaderbot-openclaw-gateway:deployment-01KZ4R0MFP41Y7AZNWK3V63991";
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps.gateway.reviewedRollbackImages = [rollbackImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway has an invalid reviewed rollback image",
    );
  });

  it("resolves a Fly deployment tag to one immutable app digest", () => {
    expect(
      resolveImmutableReleaseImage(
        "gateway",
        "registry.fly.io/leaderbot-openclaw-gateway:deployment-reviewed",
        [
          {
            Registry: "registry.fly.io",
            Repository: "leaderbot-openclaw-gateway",
            Tag: "deployment-reviewed",
            Digest:
              "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          },
        ],
        repoRoot,
      ),
    ).toBe(
      "registry.fly.io/leaderbot-openclaw-gateway@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );
  });

  it("fails closed when a release tag cannot be resolved uniquely", () => {
    expect(() =>
      resolveImmutableReleaseImage(
        "gateway",
        "registry.fly.io/leaderbot-openclaw-gateway:deployment-missing",
        [],
        repoRoot,
      ),
    ).toThrow("did not resolve to one immutable image");
  });

  it("requires an immutable image input for every production target", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "      rollback_image:\n        description: Exact reviewed immutable digest required for every production target\n        required: true\n        type: string",
      "      rollback_image:\n        description: Optional image\n        required: false\n        type: string",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must require one exact immutable image input for every production target",
    );
  });

  it("never skips gateway image validation for an empty input", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "        if: inputs.target == 'gateway'\n        env:\n          REVIEWED_IMAGE: ${{ inputs.rollback_image }}",
      "        if: inputs.target == 'gateway' && inputs.rollback_image != ''\n        env:\n          REVIEWED_IMAGE: ${{ inputs.rollback_image }}",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject an empty, mutable, or non-allowlisted gateway image before deploy",
    );
  });

  it("never lets the gateway deploy step fall back to a source build", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["deploy:gateway"] = packageJson.scripts[
      "deploy:gateway"
    ].replace(' --image "$FLY_GATEWAY_REVIEWED_IMAGE"', "");
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway deploy script must require the reviewed manifest image",
    );
  });

  it("requires the workflow to enforce the manifest image-gen digest", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--validate-reviewed-image image-gen "$REVIEWED_IMAGE"',
        '--accept-reviewed-image image-gen "$REVIEWED_IMAGE"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must enforce the reviewed image-gen digest",
    );
  });

  it("requires the workflow to enforce the manifest storage-proxy digest", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--validate-reviewed-image storage-proxy "$REVIEWED_IMAGE"',
        '--accept-reviewed-image storage-proxy "$REVIEWED_IMAGE"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must enforce the reviewed storage-proxy digest",
    );
  });

  it("requires a dedicated storage-proxy deployment credential", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replaceAll(
        "FLY_STORAGE_PROXY_DEPLOY_TOKEN",
        "FLY_IMAGE_GEN_DEPLOY_TOKEN",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use an app-scoped storage-proxy deploy token",
    );
  });

  it("accepts the exact metadata-only lifecycle gates and split R2 clients", () => {
    const root = createRepositoryFixture();
    const workflow = fs.readFileSync(
      path.join(root, ".github/workflows/deploy-production.yml"),
      "utf8",
    );
    const deployStepStart = workflow.indexOf(
      "      - name: Deploy reviewed storage-proxy config",
    );
    const rollbackStepStart = workflow.indexOf(
      "      - name: Restore captured storage-proxy release",
    );
    const rollbackStepEnd = workflow.indexOf(
      "      - name: Verify restored storage-proxy release",
      rollbackStepStart,
    );
    const deployStep = workflow.slice(deployStepStart, rollbackStepStart);
    const rollbackStep = workflow.slice(rollbackStepStart, rollbackStepEnd);

    expect(
      workflow.split("fly secrets list --app leaderbot-storage-proxy --json")
        .length - 1,
    ).toBe(2);
    expect(deployStep).toContain('.name == "R2_LIFECYCLE_ACCESS_KEY_ID"');
    expect(deployStep).toContain('.status == "Staged"');
    expect(deployStep).not.toContain('.status == "Partial"');
    expect(rollbackStep).toContain('.name == "R2_LIFECYCLE_ACCESS_KEY_ID"');
    expect(rollbackStep).toContain('.status == "Partial"');
    expect(workflow).not.toContain('.status == "Unknown"');
    expect(`${deployStep}\n${rollbackStep}`).not.toContain(".Name ==");
    expect(`${deployStep}\n${rollbackStep}`).not.toContain(".Status ==");
    expect(validateProductionRepository(root)).toEqual({
      apps: 3,
      callbacks: 2,
    });
  });

  it("executes the exact lifecycle jq gates against lowercase flyctl v0.4.85 metadata", () => {
    const root = createRepositoryFixture();
    const filters = storageProxyLifecycleJqFilters(root);
    const record = (name, status) => ({
      name,
      digest: "metadata-only-test-digest",
      created_at: "2026-08-27T00:00:00Z",
      status,
    });
    const accessKey = (status) => record("R2_LIFECYCLE_ACCESS_KEY_ID", status);
    const secretKey = (status) =>
      record("R2_LIFECYCLE_SECRET_ACCESS_KEY", status);
    const unrelatedObjectKey = record("R2_ACCESS_KEY_ID", "Deployed");

    for (const [accessStatus, secretStatus] of [
      ["Deployed", "Deployed"],
      ["Deployed", "Staged"],
      ["Staged", "Deployed"],
      ["Staged", "Staged"],
    ]) {
      expect(
        lifecycleJqFilterAccepts(filters.deploy, [
          accessKey(accessStatus),
          secretKey(secretStatus),
          unrelatedObjectKey,
        ]),
      ).toBe(true);
    }
    for (const unusableStatus of ["Partial", "Unknown"]) {
      expect(
        lifecycleJqFilterAccepts(filters.deploy, [
          accessKey(unusableStatus),
          secretKey("Deployed"),
        ]),
      ).toBe(false);
    }
    expect(
      lifecycleJqFilterAccepts(filters.deploy, [accessKey("Deployed")]),
    ).toBe(false);
    expect(
      lifecycleJqFilterAccepts(filters.deploy, [
        accessKey("Deployed"),
        accessKey("Staged"),
        secretKey("Deployed"),
      ]),
    ).toBe(false);

    for (const [accessStatus, secretStatus] of [
      ["Partial", "Deployed"],
      ["Staged", "Partial"],
      ["Partial", "Partial"],
    ]) {
      expect(
        lifecycleJqFilterAccepts(filters.rollback, [
          accessKey(accessStatus),
          secretKey(secretStatus),
          unrelatedObjectKey,
        ]),
      ).toBe(true);
    }
    for (const [accessStatus, secretStatus] of [
      ["Unknown", "Deployed"],
      ["Deployed", "Unknown"],
    ]) {
      expect(
        lifecycleJqFilterAccepts(filters.rollback, [
          accessKey(accessStatus),
          secretKey(secretStatus),
        ]),
      ).toBe(false);
    }
  });

  it("rejects a storage-proxy lifecycle gate missing one required name", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '(.name == "R2_LIFECYCLE_ACCESS_KEY_ID" or .name == "R2_LIFECYCLE_SECRET_ACCESS_KEY")',
      '(.name == "R2_LIFECYCLE_ACCESS_KEY_ID")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects a wrong storage-proxy lifecycle secret name", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '.name == "R2_LIFECYCLE_ACCESS_KEY_ID"',
      '.name == "R2_LIFECYCLE_ACCESS_KEY"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects uppercase flyctl secret metadata field names", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '.name == "R2_LIFECYCLE_ACCESS_KEY_ID"',
      '.Name == "R2_LIFECYCLE_ACCESS_KEY_ID"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects Partial as a usable deploy-gate status", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '(.status == "Deployed" or .status == "Staged")',
      '(.status == "Deployed" or .status == "Staged" or .status == "Partial")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects a lifecycle gate inspecting the wrong Fly app", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "fly secrets list --app leaderbot-storage-proxy --json",
      "fly secrets list --app storage-proxy --json",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects an Unknown lifecycle secret status", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '(.status == "Deployed" or .status == "Staged")',
      '(.status == "Deployed" or .status == "Unknown")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects a storage-proxy Fly mutation with its lifecycle gate removed", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      `          fly secrets list --app leaderbot-storage-proxy --json \\
            | jq -e '[.[] | select((.name == "R2_LIFECYCLE_ACCESS_KEY_ID" or .name == "R2_LIFECYCLE_SECRET_ACCESS_KEY") and (.status == "Deployed" or .status == "Staged")) | .name] | sort == ["R2_LIFECYCLE_ACCESS_KEY_ID", "R2_LIFECYCLE_SECRET_ACCESS_KEY"]' \\
            >/dev/null\n`,
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects printing raw storage-proxy secret metadata after the gate", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "            >/dev/null\n          args=(",
      "            >/dev/null\n          fly secrets list --app leaderbot-storage-proxy --json\n          args=(",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must gate every storage-proxy Fly mutation on exact usable lifecycle-secret metadata without exposing secret metadata",
    );
  });

  it("rejects lifecycle inspection wired to the object R2 client", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/index.ts",
      "const s3 = createLifecycleS3Client(config);",
      "const s3 = createObjectS3Client(config);",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must wire the exact separate lifecycle and object R2 credentials to their own clients",
    );
  });

  it("keeps R2_ENDPOINT as an alternative to R2_ACCOUNT_ID", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/index.ts",
      `const r2Endpoint =
    configuredEndpoint || buildR2Endpoint(getEnv("R2_ACCOUNT_ID"));`,
      'const r2Endpoint = buildR2Endpoint(getEnv("R2_ACCOUNT_ID"));',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must keep R2_ENDPOINT as the exact alternative to R2_ACCOUNT_ID",
    );
  });

  it.each([
    ["config", 'runStorageProxyStartupStage(\n    "config"'],
    ["redis_connect", 'runStorageProxyStartupStage(\n    "redis_connect"'],
    ["app_construction", 'runStorageProxyStartupStage("app_construction"'],
    ["redis_readiness", 'runStorageProxyStartupStage("redis_readiness"'],
    [
      "r2_lifecycle_preflight",
      'runStorageProxyStartupStage("r2_lifecycle_preflight"',
    ],
    ["server_bind", 'runStorageProxyStartupStage("server_bind"'],
  ])("requires the %s storage-proxy startup phase", (_phase, wiring) => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/index.ts",
      wiring,
      wiring.replace("runStorageProxyStartupStage", "runUntrackedStartupStage"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must label every startup phase and close acquired resources on failure",
    );
  });

  it("requires storage-proxy failure cleanup after backend acquisition", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      "apps/image-gen/storage-proxy/index.ts",
      "await rateLimitBackend.close().catch(() => undefined)",
      "await Promise.resolve()",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must label every startup phase and close acquired resources on failure",
    );
  });

  it("requires storage-proxy rollback verification", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--verify-restored-release storage-proxy "$rollback_image" "$rollback_config"',
        '--record-restored-release storage-proxy "$rollback_image" "$rollback_config"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify the restored storage-proxy image and configuration",
    );
  });

  it("requires manual gateway rollback input to be allowlisted", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "--validate-rollback-image gateway",
        "--accept-rollback-image gateway",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reject an empty, mutable, or non-allowlisted gateway image before deploy",
    );
  });

  it("requires the captured gateway rollback digest to be allowlisted", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        '--validate-rollback-image gateway "$rollback_image"',
        '--accept-rollback-image gateway "$rollback_image"',
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate gateway input, capture, and restore",
    );
  });

  it("requires bounded automatic rollback steps", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "Restore captured gateway release",
        "Record failed gateway deployment",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must include gateway rollback",
    );
  });

  it("reserves job time for every rollback step", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace("timeout-minutes: 15", "timeout-minutes: 30"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must reserve bounded gateway and storage-proxy rollback steps",
    );
  });

  it("requires every rollback capture to fail closed on a missing release image", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace('release_image="$(jq -er', 'release_image="$(jq -r'),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must fail closed when any rollback release is missing",
    );
  });

  it("requires rollback to restore every captured Fly configuration", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(
      root,
      ".github/workflows/deploy-production.yml",
    );
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace('--config "$rollback_config"', "--config fly.toml"),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must validate and restore every captured configuration",
    );
  });

  it("never trusts a live Fly config as rollback input", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      'rollback_config_path="$(node scripts/validate-production-deployment.mjs \\\n            --reviewed-rollback-config storage-proxy "$rollback_image")"',
      'fly config save --app leaderbot-storage-proxy --yes\n          rollback_config_path="fly.toml"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must never trust a live Fly config as rollback input",
    );
  });

  it("binds the config-only rollback plan to the captured live identity", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '--reviewed-restore-config image-gen "$rollback_image" \\\n            "$rollback_identity")',
      '--reviewed-restore-config image-gen "$rollback_image" \\\n            "deploy-999-1")',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must resolve the exact identity-bound image-gen restore config",
    );
  });

  it("binds both image-gen recovery mutations to the captured identity", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/reconcile-production-deployment.yml",
      '--reviewed-restore-config image-gen "$rollback_image" "$prior_identity"',
      '--reviewed-restore-config image-gen "$rollback_image" "deploy-999-1"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must bind both image-gen recovery mutations to the exact captured predecessor identity",
    );
  });

  it("never passes the unsupported config-show JSON flag to pinned flyctl", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "fly config show --app leaderbot-storage-proxy)",
      "fly config show --app leaderbot-storage-proxy --json)",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must use pinned flyctl config-show JSON output without unsupported --json",
    );
  });

  it("proves every settled predecessor after strict capture and before upload", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "--verify-settled-baseline storage-proxy",
      "--trust-settled-baseline storage-proxy",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must verify the captured storage-proxy predecessor before mutation",
    );
  });

  it("never replaces the captured predecessor with a synthetic rollback identity", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      '--env "LEADERBOT_DEPLOYMENT_IDENTITY=$prior_identity"',
      '--env "LEADERBOT_DEPLOYMENT_IDENTITY=rollback-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must restore the captured identity for every target",
    );
  });

  it.each([
    [
      "dedicated image-gen inspection stays opt-in",
      "Require the dedicated read-only image-gen token for preflight\n        type: boolean\n        default: false",
      "Require the dedicated read-only image-gen token for preflight\n        type: boolean\n        default: true",
    ],
    [
      "temporary organization inspection stays opt-in",
      "Use the separate temporary organization read token for image-gen preflight\n        type: boolean\n        default: false",
      "Use the separate temporary organization read token for image-gen preflight\n        type: boolean\n        default: true",
    ],
    [
      "only image-gen may request it",
      "if: inputs.image_gen_only_inspection && inputs.target != 'image-gen'",
      "if: false",
    ],
    [
      "temporary organization inspection rejects every other target",
      "if: inputs.temporary_org_inspection && (inputs.target != 'image-gen' || inputs.image_gen_only_inspection)",
      "if: inputs.temporary_org_inspection && inputs.image_gen_only_inspection",
    ],
    [
      "the two optional inspection modes cannot be combined",
      "if: inputs.temporary_org_inspection && (inputs.target != 'image-gen' || inputs.image_gen_only_inspection)",
      "if: inputs.temporary_org_inspection && inputs.target != 'image-gen'",
    ],
    [
      "an empty selected credential never falls back after lookup",
      "secrets[(inputs.target == 'image-gen' && inputs.temporary_org_inspection && 'FLY_TEMP_ORG_READONLY_TOKEN') || (inputs.target == 'image-gen' && inputs.image_gen_only_inspection && 'FLY_IMAGE_GEN_READONLY_TOKEN') || 'FLY_PRODUCTION_READONLY_TOKEN']",
      "(inputs.temporary_org_inspection && secrets.FLY_TEMP_ORG_READONLY_TOKEN) || (inputs.image_gen_only_inspection && secrets.FLY_IMAGE_GEN_READONLY_TOKEN) || secrets.FLY_PRODUCTION_READONLY_TOKEN",
    ],
    [
      "the temporary name cannot replace the default credential",
      "|| 'FLY_PRODUCTION_READONLY_TOKEN']",
      "|| 'FLY_TEMP_ORG_READONLY_TOKEN']",
      "FLY_PRODUCTION_READONLY_TOKEN may exist only in the three trusted production-inspection preflights",
    ],
    [
      "missing selected credentials stop the preflight",
      'test -n "$FLY_API_TOKEN"',
      'test -n "$FLY_API_TOKEN" || true',
    ],
  ])("enforces scoped inspection: %s", (_label, original, replacement, expectedError) => {
    const root = createRepositoryFixture();
    replaceFixtureText(root, ".github/workflows/deploy-production.yml", original, replacement);
    expect(() => validateProductionRepository(root)).toThrow(
      expectedError ?? "Image-gen-only inspection must explicitly select",
    );
  });

  it.each([
    "FLY_IMAGE_GEN_READONLY_TOKEN",
    "FLY_TEMP_ORG_READONLY_TOKEN",
  ])("keeps %s out of every other workflow", (name) => {
    const root = createRepositoryFixture();
    const file = path.join(root, ".github/workflows/main.yml");
    fs.appendFileSync(file, `\n# ${name}\n`);
    expect(() => validateProductionRepository(root)).toThrow("image-gen read-only token may appear only");
  });

  it("keeps the temporary inspection secret out of the production deploy job", () => {
    const root = createRepositoryFixture();
    const deployToken = "FLY_API_TOKEN: ${{ secrets.FLY_IMAGE_GEN_DEPLOY_TOKEN }}";
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      deployToken,
      deployToken + "\n          INSPECTION_TOKEN: ${{ secrets.FLY_TEMP_ORG_READONLY_TOKEN }}",
    );
    expect(() => validateProductionRepository(root)).toThrow("Image-gen-only inspection must explicitly select");
  });

  it("runs readonly live preflight before Node setup and production approval", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/deploy-production.yml",
      "environment: production-inspection",
      "environment: production",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run one metadata-only settled preflight in production-inspection",
    );
  });

  it("runs root contract CI on every pull request", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/main.yml",
      "  pull_request:\n",
      '  pull_request:\n    paths:\n      - "README.md"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run validate on every pull request and every main push without path filters",
    );
  });

  it("runs image-gen CI on every main push", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      "  push:\n    branches: [main]\n",
      '  push:\n    branches: [main]\n    paths:\n      - "apps/image-gen/**"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run checks on every pull request and every main push without path filters",
    );
  });

  it("requires image-gen heavy checks to use the exact change classifier", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-ci.yml",
      "    if: needs.changes.outputs.image_gen == 'true'\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run checks on every pull request and every main push without path filters",
    );
  });

  it("runs migration smoke on every pull request", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-migration-smoke.yml",
      "  pull_request:\n",
      '  pull_request:\n    paths-ignore:\n      - "docs/**"\n',
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must run migrate on every pull request and every main push without path filters",
    );
  });

  it("requires credit migration smoke verification to use the exact runtime principal", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-migration-smoke.yml",
      "runtime_credit_smoke:runtime_credit_smoke@127.0.0.1:3306/test_image_gen",
      "root:root@127.0.0.1:3306/test_image_gen",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "migration smoke CI must exercise only explicit staged modes",
    );
  });

  it("builds the production definer-grant bundle before its MySQL smoke test", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-migration-smoke.yml",
      "          pnpm run build:docker\n",
      "",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "migration smoke CI must exercise only explicit staged modes",
    );
  });

  it("rejects building the production definer-grant bundle after its MySQL smoke test", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-migration-smoke.yml",
      "          pnpm run build:docker\n          pnpm run db:test-production-migrator\n",
      "          pnpm run db:test-production-migrator\n          pnpm run build:docker\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "migration smoke CI must build the exact definer-grant bundle before its MySQL integration test",
    );
  });

  it("keeps schema transition verification on the exact migration principal", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-schema-transition.yml",
      "LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-credit-wallet-transition",
      "LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-credit-wallet",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must fingerprint the final credit schema with the migration principal",
    );
  });

  it("fails closed when migration change classification loses full history", () => {
    const root = createRepositoryFixture();
    replaceFixtureText(
      root,
      ".github/workflows/image-gen-migration-smoke.yml",
      "          fetch-depth: 0\n",
      "          fetch-depth: 1\n",
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must classify exact changed paths before expensive source CI",
    );
  });

  it("pins third-party actions in exact-source root CI", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/main.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6",
        "actions/checkout@v6",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "must pin required source-CI actions",
    );
  });

  it("pins third-party actions in exact-source image CI", () => {
    const root = createRepositoryFixture();
    const workflowPath = path.join(root, ".github/workflows/image-gen-ci.yml");
    const workflow = fs.readFileSync(workflowPath, "utf8");
    fs.writeFileSync(
      workflowPath,
      workflow.replace(
        "pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4",
        "pnpm/action-setup@v4",
      ),
    );

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen source CI must pin every third-party action",
    );
  });

  it("requires the canonical image-gen script to carry the reviewed digest", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["deploy:image-gen"] = packageJson.scripts[
      "deploy:image-gen"
    ].replace('--image "$FLY_IMAGE_GEN_REVIEWED_IMAGE"', "");
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "image-gen deploy script must require the reviewed manifest image",
    );
  });

  it.each([
    ["--settled-live image-gen --output-json", "--live image-gen"],
    ["'select(.expectedImage == $image) | .identity'", "'.identity'"],
    [
      'test "$(jq -cS . <<<"$settled_state")" = "$(jq -cS . <<<"$confirmed_settled_state")"',
      "true",
    ],
    [
      "GITHUB_TOKEN: ${{ github.token }}\n        run: |\n          mkdir -p",
      "# token omitted\n        run: |\n          mkdir -p",
    ],
  ])(
    "requires exact settlement evidence in rollback capture: %s",
    (before, after) => {
      const root = createRepositoryFixture();
      replaceFixtureText(
        root,
        ".github/workflows/deploy-production.yml",
        before,
        after,
      );

      expect(() => validateProductionRepository(root)).toThrow(
        "must capture and reprove the exact settled image-gen rollback tuple",
      );
    },
  );

  it("requires the canonical storage-proxy script to carry an allowlisted digest", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["deploy:storage-proxy"] = packageJson.scripts[
      "deploy:storage-proxy"
    ].replace(
      '--validate-rollback-image storage-proxy "$FLY_STORAGE_PROXY_REVIEWED_IMAGE"',
      "true",
    );
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "storage-proxy deploy script must require the reviewed manifest image",
    );
  });

  it("requires direct deploy scripts to enforce the manifest gate", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["deploy:gateway"] = packageJson.scripts[
      "deploy:gateway"
    ].replace(
      "node scripts/validate-production-deployment.mjs --validate-target-enabled gateway && ",
      "",
    );
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "gateway deploy script must enforce the manifest deployment gate",
    );
  });

  it("binds operator drift scripts to the settled live identity", () => {
    const root = createRepositoryFixture();
    const packagePath = path.join(root, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    packageJson.scripts["production:drift:image-gen"] =
      "node scripts/validate-production-deployment.mjs --live image-gen";
    fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    expect(() => validateProductionRepository(root)).toThrow(
      "production:drift:image-gen must verify drift against the settled live identity",
    );
  });

  it("blocks detached Machines before deployment", () => {
    const result = checkLiveFlyDrift("gateway", {
      rootDir: repoRoot,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          return JSON.stringify({
            app: "leaderbot-openclaw-gateway",
            env: {},
            processes: {},
            http_service: {
              processes: ["app"],
              checks: [{ path: "/healthz" }],
            },
          });
        }
        if (command === "machine list") {
          return JSON.stringify([
            {
              id: "detached-test-machine",
              state: "started",
              config: { metadata: { fly_process_group: "app" } },
            },
          ]);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 1,
              CPUKind: "shared",
              CPUs: 4,
              Memory: 4096,
            },
          ]);
        }
        throw new Error(`Unexpected fly command: ${args.join(" ")}`);
      },
    });

    expect(result.blockingErrors).toContain(
      "detached Machine detected: detached-test-machine",
    );
  });

  it("recognizes an exact reviewed image and config as a deploy no-op", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const image = manifest.apps["storage-proxy"].reviewedImage;
    const result = checkProductionDeployNoop("storage-proxy", image, {
      rootDir: repoRoot,
      runFly: storageProxyFlyState(image),
    });

    expect(result.exact).toBe(true);
    expect(result.drift).toEqual([]);
  });

  it("requires deployment when the reviewed config drifts despite the same image", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const image = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(image);
    const result = checkProductionDeployNoop("storage-proxy", image, {
      rootDir: repoRoot,
      runFly(args) {
        const live = JSON.parse(canonical(args));
        if (args.slice(0, 2).join(" ") === "config show") {
          live.http_service.internal_port = 9999;
        }
        return JSON.stringify(live);
      },
    });

    expect(result.exact).toBe(false);
    expect(result.drift).toContain(
      "http_service.internal_port: expected 8787, got 9999",
    );
  });

  it("requires deployment when the live image does not match the reviewed image", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const mismatchedImage = `registry.fly.io/leaderbot-storage-proxy@sha256:${"f".repeat(64)}`;

    const result = checkProductionDeployNoop("storage-proxy", reviewedImage, {
      rootDir: repoRoot,
      runFly: storageProxyFlyState(mismatchedImage),
    });

    expect(result.exact).toBe(false);
    expect(result.drift.some((entry) => entry.includes("image"))).toBe(true);
  });

  it("gates every deploy job on the duplicate-deploy preflight output", () => {
    const workflow = fs.readFileSync(
      path.join(repoRoot, ".github/workflows/deploy-production.yml"),
      "utf8",
    );
    expect(workflow).toContain("id: duplicate-deploy-check");
    expect(workflow).toContain("scripts/check-production-deploy-noop.mjs \\");
    expect(workflow).toContain(
      "deploy_required: ${{ steps.duplicate-deploy-check.outputs.deploy_required }}",
    );
    expect(
      workflow.match(
        /if: inputs\.target == '(?:gateway|image-gen|storage-proxy)' && needs\.validate\.outputs\.deploy_required == 'true'/g,
      ),
    ).toHaveLength(3);
  });

  it("fails closed when the live gateway volume mount drifts", () => {
    const result = checkLiveFlyDrift("gateway", {
      rootDir: repoRoot,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          return JSON.stringify({
            app: "leaderbot-openclaw-gateway",
            env: {},
            processes: {},
            mounts: [{ source: "wrong_volume", destination: "/data" }],
            http_service: {
              processes: ["app"],
              checks: [{ path: "/healthz" }],
            },
          });
        }
        if (command === "machine list") {
          return JSON.stringify([
            {
              id: "managed-gateway-machine",
              state: "started",
              config: {
                guest: { cpu_kind: "shared", cpus: 4, memory_mb: 4096 },
                metadata: {
                  fly_platform_version: "v2",
                  fly_process_group: "app",
                },
              },
            },
          ]);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 1,
              CPUKind: "shared",
              CPUs: 4,
              Memory: 4096,
            },
          ]);
        }
        throw new Error(`Unexpected fly command: ${args.join(" ")}`);
      },
    });

    expect(result.blockingErrors).toContain(
      "live volume mounts differ from the production fly.toml",
    );
  });

  it("fails strict drift when a desired Machine is stopped", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "machine list")
          return canonical(args);
        const machines = JSON.parse(canonical(args));
        machines[0].state = "stopped";
        return JSON.stringify(machines);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        "Machine 30000000000001 in app is not started",
        "started Machines for app: expected 1, got 0",
      ]),
    );
  });

  it.each([
    [
      "auto-destroy",
      (machine) => {
        machine.config.auto_destroy = true;
      },
    ],
    [
      "restart",
      (machine) => {
        machine.config.restart = { policy: "always" };
      },
    ],
    [
      "schedule",
      (machine) => {
        machine.config.schedule = "hourly";
      },
    ],
    [
      "statics",
      (machine) => {
        machine.config.statics = [{ guest_path: "/tmp" }];
      },
    ],
    [
      "secrets",
      (machine) => {
        machine.config.secrets = { NODE_OPTIONS: "malicious" };
      },
    ],
    [
      "dns",
      (machine) => {
        machine.config.dns = { skip_registration: true };
      },
    ],
    [
      "checks",
      (machine) => {
        machine.config.checks = { hidden: {} };
      },
    ],
    [
      "standbys",
      (machine) => {
        machine.config.standbys = ["other-machine"];
      },
    ],
    [
      "rootfs",
      (machine) => {
        machine.config.rootfs = { size_gb: 100 };
      },
    ],
    [
      "unknown",
      (machine) => {
        machine.config.unreviewed = true;
      },
    ],
    [
      "guest override",
      (machine) => {
        machine.config.guest.gpu_kind = "a100";
      },
    ],
    [
      "region",
      (machine) => {
        machine.region = "iad";
      },
    ],
  ])("blocks %s Machine configuration drift", (_label, mutate) => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "machine list")
          return canonical(args);
        const machines = JSON.parse(canonical(args));
        mutate(machines[0]);
        return JSON.stringify(machines);
      },
    });

    expect(result.blockingErrors.length).toBeGreaterThan(0);
  });

  it.each([
    [
      "init",
      (machine) => {
        machine.config.init.cmd = ["node", "unreviewed.cjs"];
      },
      "init command",
    ],
    [
      "environment",
      (machine) => {
        machine.config.env.NODE_OPTIONS = "--require=/tmp/x";
      },
      "environment differs",
    ],
    [
      "mount",
      (machine) => {
        machine.config.mounts = [{ volume: "other", path: "/data" }];
      },
      "mounts differ",
    ],
    [
      "service",
      (machine) => {
        machine.config.services[0].internal_port = 9999;
      },
      "services differ",
    ],
  ])("blocks exact per-Machine %s drift", (_label, mutate, expected) => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "machine list")
          return canonical(args);
        const machines = JSON.parse(canonical(args));
        mutate(machines[0]);
        return JSON.stringify(machines);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([expect.stringContaining(expected)]),
    );
  });

  it("accepts pinned-flyctl Machine defaults, immutable image_ref, API nanoseconds, and reordered services", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "machine list")
          return canonical(args);
        const machines = JSON.parse(canonical(args));
        const machine = machines[0];
        machine.config.image =
          "registry.fly.io/leaderbot-storage-proxy:deployment-200";
        machine.config.auto_destroy = false;
        machine.config.dns = {};
        machine.config.restart = { policy: "on-failure", max_retries: 10 };
        machine.config.services[0].ports.reverse();
        machine.config.services[0].ports[0].handlers.reverse();
        machine.config.services[0].checks[0].interval = 15_000_000_000;
        machine.config.services[0].checks[0].timeout = 5_000_000_000;
        machine.config.services[0].checks[0].grace_period = 60_000_000_000;
        return JSON.stringify(machines);
      },
    });

    for (const unexpected of ["image", "restart", "DNS", "services differ"]) {
      expect(result.blockingErrors).not.toEqual(
        expect.arrayContaining([expect.stringContaining(unexpected)]),
      );
    }
  });

  it("rejects invalid Machine service-check nanosecond values", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    for (const invalid of [15.5, Number.MAX_SAFE_INTEGER]) {
      const result = checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        runFly(args) {
          if (args.slice(0, 2).join(" ") !== "machine list")
            return canonical(args);
          const machines = JSON.parse(canonical(args));
          machines[0].config.services[0].checks[0].interval = invalid;
          return JSON.stringify(machines);
        },
      });
      expect(result.blockingErrors).toEqual(
        expect.arrayContaining([expect.stringContaining("services differ")]),
      );
    }
  });

  it("treats Machine stop timeout numbers as API nanoseconds", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["image-gen"].reviewedImage;
    const canonical = imageGenFlyState(reviewedImage);
    const inspect = (timeout) =>
      checkLiveFlyDrift("image-gen", {
        rootDir: repoRoot,
        runFly(args) {
          if (args.slice(0, 2).join(" ") !== "machine list")
            return canonical(args);
          const machines = JSON.parse(canonical(args));
          for (const machine of machines) {
            machine.config.stop_config = { signal: "SIGTERM", timeout };
          }
          return JSON.stringify(machines);
        },
      });

    expect(inspect(300_000_000_000).blockingErrors).not.toEqual(
      expect.arrayContaining([expect.stringContaining("stop configuration")]),
    );
    for (const invalid of [300.5, Number.MAX_SAFE_INTEGER]) {
      expect(inspect(invalid).blockingErrors).toEqual(
        expect.arrayContaining([expect.stringContaining("stop configuration")]),
      );
    }
  });

  it("rejects an immutable config.image that conflicts with image_ref", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "machine list")
          return canonical(args);
        const machines = JSON.parse(canonical(args));
        machines[0].config.image = `registry.fly.io/leaderbot-storage-proxy@sha256:${"e".repeat(64)}`;
        return JSON.stringify(machines);
      },
    });

    expect(result.blockingErrors).toContain(
      "Machine 30000000000001 image_ref conflicts with config.image",
    );
  });

  it("fails strict drift when a Machine has a different deployment identity", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      expectedDeploymentIdentity: "deploy-123-2",
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        const value = JSON.parse(canonical(args));
        if (command === "config show") {
          value.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
        } else if (command === "machine list") {
          value[0].config.env = {
            LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-122-1",
          };
        }
        return JSON.stringify(value);
      },
    });

    expect(result.blockingErrors).toContain(
      "Machine 30000000000001 deployment identity is outside the exact recovery set",
    );
  });

  it("blocks an image-gen Machine that is not on the reviewed digest", () => {
    const unreviewedImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const runFly = imageGenFlyState(unreviewedImage);

    const result = checkLiveFlyDrift("image-gen", {
      rootDir: repoRoot,
      runFly,
    });

    expect(result.blockingErrors).toContain(
      "Machine 10000000000001 image differs from the reviewed production digest",
    );

    const predeploy = checkLiveFlyDrift("image-gen", {
      rootDir: repoRoot,
      runFly,
      allowReviewedRollbackImage: true,
    });
    expect(predeploy.blockingErrors).toContain(
      "Machine 10000000000001 image is not an approved rollback image",
    );
  });

  it("accepts Fly-normalized image-gen duration values", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["image-gen"].reviewedImage;
    const canonical = imageGenFlyState(reviewedImage);
    const result = checkLiveFlyDrift("image-gen", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "config show") {
          return canonical(args);
        }
        const live = JSON.parse(canonical(args));
        live.primary_region = "ams";
        live.kill_signal = "SIGTERM";
        live.kill_timeout = "5m0s";
        live.build = { dockerfile: "Dockerfile" };
        live.deploy = {
          release_command:
            "timeout -k 30s 8m env LEADERBOT_PRODUCTION_MIGRATION_MODE=verify-artifact node dist/migrate-production.cjs",
          release_command_timeout: "10m0s",
        };
        return JSON.stringify(live);
      },
    });

    expect(result.reconcilableDrift).not.toEqual(
      expect.arrayContaining([
        expect.stringContaining("kill_timeout"),
        expect.stringContaining("release_command_timeout"),
      ]),
    );
  });

  it("accepts semantically equal explicit Fly HTTP check durations", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const inspect = (gracePeriod) =>
      checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        runFly(args) {
          if (args.slice(0, 2).join(" ") !== "config show") {
            return canonical(args);
          }
          const live = JSON.parse(canonical(args));
          live.http_service.checks[0].interval = "15000ms";
          live.http_service.checks[0].timeout = "0m5s";
          live.http_service.checks[0].grace_period = gracePeriod;
          return JSON.stringify(live);
        },
      });

    expect(inspect("1m0s").reconcilableDrift).toEqual([]);
  });

  it.each([
    [
      "a different duration",
      (check) => {
        check.grace_period = "59s";
      },
    ],
    [
      "a missing duration",
      (check) => {
        delete check.grace_period;
      },
    ],
    [
      "a null duration",
      (check) => {
        check.grace_period = null;
      },
    ],
    [
      "a numeric duration",
      (check) => {
        check.grace_period = 60;
      },
    ],
    [
      "a unitless duration",
      (check) => {
        check.grace_period = "60";
      },
    ],
    [
      "a negative duration",
      (check) => {
        check.grace_period = "-60s";
      },
    ],
    [
      "a malformed duration",
      (check) => {
        check.grace_period = "sixty";
      },
    ],
    [
      "an unknown-unit duration",
      (check) => {
        check.grace_period = "1d";
      },
    ],
  ])("rejects %s in a Fly HTTP check", (_label, mutate) => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "config show") {
          return canonical(args);
        }
        const live = JSON.parse(canonical(args));
        mutate(live.http_service.checks[0]);
        return JSON.stringify(live);
      },
    });

    expect(result.reconcilableDrift).toEqual(
      expect.arrayContaining([
        expect.stringContaining("http_service.checks[0].grace_period"),
      ]),
    );
  });

  it("accepts only canonical Fly-managed builder metadata", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["image-gen"].reviewedImage;
    const canonical = imageGenFlyState(reviewedImage);
    const inspect = (builderId) =>
      checkLiveFlyDrift("image-gen", {
        rootDir: repoRoot,
        runFly(args) {
          if (args.slice(0, 2).join(" ") !== "machine list") {
            return canonical(args);
          }
          const machines = JSON.parse(canonical(args));
          for (const machine of machines) {
            machine.config.metadata.fly_builder_id = builderId;
          }
          return JSON.stringify(machines);
        },
      });

    expect(inspect("683e341b47e018").blockingErrors).not.toEqual(
      expect.arrayContaining([expect.stringContaining("builder metadata")]),
    );
    for (const invalid of [
      "not-a-builder",
      null,
      12345678901234,
      ["683e341b47e018"],
    ]) {
      expect(inspect(invalid).blockingErrors).toEqual(
        expect.arrayContaining([
          expect.stringContaining("invalid builder metadata"),
        ]),
      );
    }
  });

  it("allows only an approved previous image during predeploy drift", () => {
    const root = createRepositoryFixture();
    const previousImage =
      "registry.fly.io/leaderbot-fb-image-gen@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.apps["image-gen"].reviewedRollbackImages = [previousImage];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    const predeploy = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly: imageGenFlyState(previousImage),
      allowReviewedRollbackImage: true,
    });
    expect(predeploy.blockingErrors).not.toEqual(
      expect.arrayContaining([
        expect.stringContaining("Machine 10000000000001 image"),
      ]),
    );
    expect(predeploy.reconcilableDrift).toContain(
      "Machine 10000000000001 uses an approved rollback image before deployment",
    );

    const postdeploy = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly: imageGenFlyState(previousImage),
    });
    expect(postdeploy.blockingErrors).toContain(
      "Machine 10000000000001 image differs from the reviewed production digest",
    );
  });

  it("blocks every non-image config drift during predeploy recovery", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(legacyImage);

    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      allowReviewedRollbackImage: true,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "config show") {
          return canonical(args);
        }
        const live = JSON.parse(canonical(args));
        live.primary_region = "iad";
        return JSON.stringify(live);
      },
    });

    expect(result.reconcilableDrift).toContain(
      "Machine 30000000000001 uses an approved rollback image before deployment",
    );
    expect(result.blockingErrors).toContain(
      'primary_region: expected "ams", got "iad"',
    );
  });

  it("verifies the exact captured storage-proxy rollback image and config", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const configPath = "apps/image-gen/storage-proxy/fly.toml";

    const restored = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly: storageProxyFlyState(reviewedImage),
      expectedImage: reviewedImage,
      configPath,
    });
    expect(restored.blockingErrors).toEqual([]);
    expect(restored.reconcilableDrift).toEqual([]);

    const wrongImage =
      "registry.fly.io/leaderbot-storage-proxy@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const drifted = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly: storageProxyFlyState(wrongImage),
      expectedImage: reviewedImage,
      configPath,
    });
    expect(drifted.blockingErrors).toContain(
      "Machine 30000000000001 image differs from the captured rollback digest",
    );
  });

  it("blocks executable and security drift while reporting safe config drift", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "config show") {
          return canonical(args);
        }
        const live = JSON.parse(canonical(args));
        live.primary_region = "iad";
        live.deploy = {
          strategy: "immediate",
          release_command: "node unreviewed-release-command.cjs",
        };
        live.http_service.internal_port = 9999;
        live.http_service.checks[0].timeout = "30s";
        return JSON.stringify(live);
      },
    });

    expect(result.reconcilableDrift).toEqual(
      expect.arrayContaining([
        expect.stringContaining("primary_region"),
        expect.stringContaining("http_service.checks[0].timeout"),
      ]),
    );
    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("deploy.strategy"),
        expect.stringContaining("deploy.release_command"),
        expect.stringContaining("http_service.internal_port"),
      ]),
    );
  });

  it("blocks live process and environment drift even during predeploy", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: repoRoot,
      allowReviewedRollbackImage: true,
      runFly(args) {
        if (args.slice(0, 2).join(" ") !== "config show") {
          return canonical(args);
        }
        const live = JSON.parse(canonical(args));
        live.processes.app = "node unreviewed.cjs";
        live.env.UNREVIEWED_SECURITY_BYPASS = "true";
        return JSON.stringify(live);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        "live process commands differ from the production fly.toml",
        "env.UNREVIEWED_SECURITY_BYPASS: live-only value",
      ]),
    );
  });

  it("binds live recovery to the exact interrupted deployment identity", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    const canonical = storageProxyFlyState(reviewedImage);
    const runFly = (args) => {
      const command = args.slice(0, 2).join(" ");
      if (command === "machine list") {
        const machines = JSON.parse(canonical(args));
        for (const machine of machines) {
          machine.config.env = {
            ...machine.config.env,
            LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-123-2",
          };
        }
        return JSON.stringify(machines);
      }
      if (command !== "config show") {
        return canonical(args);
      }
      const live = JSON.parse(canonical(args));
      live.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
      return JSON.stringify(live);
    };

    expect(
      checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        runFly,
        expectedDeploymentIdentity: "deploy-123-2",
      }).blockingErrors,
    ).toEqual([]);
    expect(
      checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        runFly,
        expectedDeploymentIdentity: "deploy-999-2",
      }).blockingErrors,
    ).toContain("deployment identity: expected deploy-999-2, got deploy-123-2");
  });

  it("rejects scale-count tolerance outside restored-release context", () => {
    expect(() =>
      checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        allowScaleCountDrift: true,
      }),
    ).toThrow(
      "scale count drift allowance requires restored-release verification context",
    );
  });

  it("rejects scale-count tolerance for a deploy identity", () => {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    const reviewedImage = manifest.apps["storage-proxy"].reviewedImage;
    expect(() =>
      checkLiveFlyDrift("storage-proxy", {
        rootDir: repoRoot,
        expectedImage: reviewedImage,
        configPath: "apps/image-gen/storage-proxy/fly.toml",
        expectedDeploymentIdentity: "deploy-123-2",
        capturedPriorImage: reviewedImage,
        allowReviewedMachineImages: true,
        allowScaleCountDrift: true,
      }),
    ).toThrow(
      "scale count drift allowance requires the exact captured prior identity",
    );
  });

  it("rejects scale-count tolerance with a non-reviewed config copy", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    expect(() =>
      checkLiveFlyDrift("storage-proxy", {
        rootDir: root,
        expectedImage: legacyImage,
        configPath: "apps/image-gen/storage-proxy/fly.toml",
        expectedDeploymentIdentity: "deploy-123-2",
        capturedPriorIdentity: "deploy-123-2",
        capturedPriorImage: legacyImage,
        interruptedDeploymentIdentity: "deploy-124-1",
        allowReviewedMachineImages: true,
        allowScaleCountDrift: true,
      }),
    ).toThrow(
      "scale count drift allowance requires the reviewed restore config",
    );
  });

  it("allows only process counts during exact partial-rollback recovery", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const reviewedConfigPath =
      manifest.apps["storage-proxy"].reviewedRollbackConfigs[legacyImage].path;
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedImage: legacyImage,
      configPath: reviewedConfigPath,
      expectedDeploymentIdentity: "deploy-123-2",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      interruptedDeploymentIdentity: "deploy-124-1",
      allowReviewedMachineImages: true,
      allowScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          return JSON.stringify({
            app: "leaderbot-storage-proxy",
            primary_region: "ams",
            deploy: { strategy: "rolling" },
            env: {
              LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-123-2",
            },
            processes: {},
            http_service: {
              internal_port: 8787,
              force_https: true,
              auto_stop_machines: "stop",
              auto_start_machines: true,
              min_machines_running: 1,
              processes: ["app"],
              checks: [],
            },
          });
        }
        if (command === "machine list") {
          return JSON.stringify([
            {
              id: "30000000000001",
              state: "started",
              region: "ams",
              image_ref: immutableImageRef(legacyImage),
              config: {
                image: legacyImage,
                init: {},
                env: {
                  FLY_PROCESS_GROUP: "app",
                  PRIMARY_REGION: "ams",
                  LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-123-2",
                },
                guest: { cpu_kind: "shared", cpus: 1, memory_mb: 256 },
                metadata: {
                  fly_platform_version: "v2",
                  fly_process_group: "app",
                },
                mounts: [],
                services: [
                  {
                    protocol: "tcp",
                    internal_port: 8787,
                    autostop: "stop",
                    autostart: true,
                    min_machines_running: 1,
                    ports: [
                      { port: 80, handlers: ["http"], force_https: true },
                      { port: 443, handlers: ["http", "tls"] },
                    ],
                    checks: [],
                  },
                ],
              },
            },
          ]);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 2,
              CPUKind: "performance",
              CPUs: 1,
              Memory: 256,
            },
          ]);
        }
        throw new Error(`Unexpected fly command: ${args.join(" ")}`);
      },
    });

    expect(result.reconcilableDrift).toContain(
      "scale.app.count: expected 1, got 2",
    );
    expect(result.blockingErrors).toContain(
      'scale.app.cpuKind: expected "shared", got "performance"',
    );
  });

  it("allows a fully empty Machine and scale state only for exact interrupted recovery", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage, runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(runtimeImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "machine list" || command === "scale show") {
          return "[]";
        }
        const live = JSON.parse(canonical(args));
        live.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
        return JSON.stringify(live);
      },
    });

    expect(result.blockingErrors).toEqual([]);
    expect(result.reconcilableDrift).toEqual(
      expect.arrayContaining([
        "started Machines for app: expected 1, got 0",
        "missing live scale for process group app",
      ]),
    );
  });

  it("rejects zero-resource recovery as soon as any unexpected Machine remains", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage, runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(runtimeImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "scale show") return "[]";
        if (command === "machine list") {
          const machines = JSON.parse(canonical(args));
          machines[0].config.metadata.fly_process_group = "malicious";
          return JSON.stringify(machines);
        }
        const live = JSON.parse(canonical(args));
        live.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
        return JSON.stringify(live);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("unexpected process group"),
        "missing live scale for process group app",
      ]),
    );
  });

  it("classifies image-gen rolling Machines by their complete prior or current release tuple", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { bridgeImage, legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const runFly = (args) => {
      const command = args.slice(0, 2).join(" ");
      if (command === "config show") {
        return JSON.stringify(imageGenLiveConfig("deploy-124-1", { root }));
      }
      if (command === "machine list") {
        const machines = [];
        for (const processGroup of ["app", "worker"]) {
          const priorConfig = imageGenRollbackMachineConfig(
            legacyImage,
            processGroup,
          );
          priorConfig.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
          machines.push({
            id: `${processGroup}-prior`,
            state: processGroup === "app" ? "stopped" : "started",
            region: "ams",
            image_ref: immutableImageRef(legacyImage),
            config: priorConfig,
          });
          const currentConfig = imageGenMachineConfig(
            bridgeImage,
            processGroup,
            { root },
          );
          currentConfig.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          machines.push({
            id: `${processGroup}-current`,
            state: "started",
            region: "ams",
            image_ref: immutableImageRef(bridgeImage),
            config: currentConfig,
          });
        }
        return JSON.stringify(machines);
      }
      if (command === "scale show") {
        return JSON.stringify([
          { Process: "app", Count: 2, CPUKind: "shared", CPUs: 1, Memory: 256 },
          {
            Process: "worker",
            Count: 2,
            CPUKind: "shared",
            CPUs: 1,
            Memory: 256,
          },
        ]);
      }
      throw new Error(`Unexpected fly command: ${args.join(" ")}`);
    };
    const partial = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
    });

    expect(partial.blockingErrors).toEqual([]);
    expect(partial.reconcilableDrift).toContain(
      "started Machines for app: expected 2, got 1",
    );
    const strict = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly,
      expectedDeploymentIdentity: "deploy-124-1",
    });
    expect(strict.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("deployment identity is outside"),
        expect.stringContaining("is not started"),
        expect.stringContaining("image differs"),
      ]),
    );
  });

  it("accepts an exact config-only predecessor during interrupted scale drift", () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const app = manifest.apps["image-gen"];
    const predecessor = app.reviewedSettledPredecessor;
    const currentIdentity = "deploy-32815574535-1";
    const runFly = (args) => {
      const command = args.slice(0, 2).join(" ");
      if (command === "config show") {
        return JSON.stringify(imageGenLiveConfig(currentIdentity, { root }));
      }
      if (command === "machine list") {
        const machines = [];
        for (const processGroup of ["app", "worker"]) {
          machines.push({
            id: `${processGroup}-current`,
            state: "started",
            region: "ams",
            image_ref: immutableImageRef(app.reviewedImage),
            config: imageGenMachineConfig(app.reviewedImage, processGroup, {
              root,
              identity: currentIdentity,
            }),
          });
          machines.push({
            id: `${processGroup}-prior`,
            state: "started",
            region: "ams",
            image_ref: immutableImageRef(predecessor.image),
            config: imageGenMachineConfig(predecessor.image, processGroup, {
              root,
              configPath: predecessor.path,
              identity: predecessor.identity,
            }),
          });
        }
        return JSON.stringify(machines);
      }
      if (command === "scale show") {
        return JSON.stringify([
          { Process: "app", Count: 3, CPUKind: "shared", CPUs: 1, Memory: 256 },
          {
            Process: "worker",
            Count: 3,
            CPUKind: "shared",
            CPUs: 1,
            Memory: 256,
          },
        ]);
      }
      throw new Error(`Unexpected fly command: ${args.join(" ")}`);
    };

    const result = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly,
      expectedDeploymentIdentity: currentIdentity,
      capturedPriorIdentity: predecessor.identity,
      capturedPriorImage: predecessor.image,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
    });

    expect(result.blockingErrors).toEqual([]);
    expect(result.reconcilableDrift).toEqual(
      expect.arrayContaining([
        "scale.app.count: expected 2, got 3",
        "scale.worker.count: expected 2, got 3",
      ]),
    );

    const restored = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly(args) {
        if (args.slice(0, 2).join(" ") === "config show") {
          return JSON.stringify(
            imageGenLiveConfig(predecessor.identity, {
              root,
              configPath: predecessor.path,
            }),
          );
        }
        return runFly(args);
      },
      expectedImage: predecessor.image,
      configPath: predecessor.path,
      expectedDeploymentIdentity: predecessor.identity,
      capturedPriorIdentity: predecessor.identity,
      capturedPriorImage: predecessor.image,
      interruptedDeploymentIdentity: currentIdentity,
      allowReviewedMachineImages: true,
      allowScaleCountDrift: true,
    });

    expect(restored.blockingErrors).toEqual([]);
    expect(restored.reconcilableDrift).toEqual(
      expect.arrayContaining([
        "scale.app.count: expected 2, got 3",
        "scale.worker.count: expected 2, got 3",
      ]),
    );
  });

  it("accepts complete prior and current image-gen tuples during a partial rollback", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { bridgeImage, legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const rollbackConfig =
      manifest.apps["image-gen"].reviewedRollbackConfigs[legacyImage].path;
    const result = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      expectedImage: legacyImage,
      configPath: rollbackConfig,
      expectedDeploymentIdentity: "deploy-123-2",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      interruptedDeploymentIdentity: "deploy-124-1",
      allowReviewedMachineImages: true,
      allowScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          return JSON.stringify(
            imageGenLiveConfig("deploy-123-2", { rollback: true }),
          );
        }
        if (command === "machine list") {
          const machines = [];
          for (const processGroup of ["app", "worker"]) {
            const priorConfig = imageGenRollbackMachineConfig(
              legacyImage,
              processGroup,
            );
            priorConfig.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
            machines.push({
              id: `${processGroup}-prior`,
              state: "started",
              region: "ams",
              image_ref: immutableImageRef(legacyImage),
              config: priorConfig,
            });
            const currentConfig = imageGenMachineConfig(
              bridgeImage,
              processGroup,
              { root },
            );
            currentConfig.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
            machines.push({
              id: `${processGroup}-current`,
              state: processGroup === "worker" ? "stopped" : "started",
              region: "ams",
              image_ref: immutableImageRef(bridgeImage),
              config: currentConfig,
            });
          }
          return JSON.stringify(machines);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 2,
              CPUKind: "shared",
              CPUs: 1,
              Memory: 256,
            },
            {
              Process: "worker",
              Count: 2,
              CPUKind: "shared",
              CPUs: 1,
              Memory: 256,
            },
          ]);
        }
        throw new Error(`Unexpected fly command: ${args.join(" ")}`);
      },
    });

    expect(result.blockingErrors).toEqual([]);
    expect(result.reconcilableDrift).toContain(
      "started Machines for worker: expected 2, got 1",
    );
  });

  it("classifies storage rolling Machines by their complete prior or current release tuple", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage, runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(runtimeImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          const live = JSON.parse(canonical(args));
          live.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          return JSON.stringify(live);
        }
        if (command === "machine list") {
          const current = JSON.parse(canonical(args))[0];
          current.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          const prior = structuredClone(current);
          prior.id = "storage-proxy-prior";
          prior.image_ref = immutableImageRef(legacyImage);
          prior.config = storageProxyRollbackMachineConfig(legacyImage);
          prior.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
          return JSON.stringify([current, prior]);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 2,
              CPUKind: "shared",
              CPUs: 1,
              Memory: 256,
            },
          ]);
        }
        return canonical(args);
      },
    });

    expect(result.blockingErrors).toEqual([]);
    expect(result.reconcilableDrift).toEqual(
      expect.arrayContaining([
        "Machine storage-proxy-prior uses an approved rollback image before deployment",
        "scale.app.count: expected 1, got 2",
      ]),
    );
  });

  it("accepts the same two complete tuples during a partial rollback", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage, runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const rollbackConfig =
      manifest.apps["storage-proxy"].reviewedRollbackConfigs[legacyImage].path;
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedImage: legacyImage,
      configPath: rollbackConfig,
      expectedDeploymentIdentity: "deploy-123-2",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      interruptedDeploymentIdentity: "deploy-124-1",
      allowReviewedMachineImages: true,
      allowScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          return JSON.stringify({
            app: "leaderbot-storage-proxy",
            primary_region: "ams",
            deploy: { strategy: "rolling" },
            env: {
              LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-123-2",
            },
            processes: {},
            http_service: {
              internal_port: 8787,
              force_https: true,
              auto_stop_machines: "stop",
              auto_start_machines: true,
              min_machines_running: 1,
              processes: ["app"],
              checks: [],
            },
          });
        }
        if (command === "machine list") {
          const prior = {
            id: "storage-proxy-prior",
            state: "started",
            region: "ams",
            image_ref: immutableImageRef(legacyImage),
            config: storageProxyRollbackMachineConfig(legacyImage),
          };
          prior.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
          const current = {
            id: "storage-proxy-current",
            state: "stopped",
            region: "ams",
            image_ref: immutableImageRef(runtimeImage),
            config: storageProxyMachineConfig(runtimeImage),
          };
          current.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          return JSON.stringify([prior, current]);
        }
        if (command === "scale show") {
          return JSON.stringify([
            {
              Process: "app",
              Count: 2,
              CPUKind: "shared",
              CPUs: 1,
              Memory: 256,
            },
          ]);
        }
        throw new Error(`Unexpected fly command: ${args.join(" ")}`);
      },
    });

    expect(result.blockingErrors).toEqual([]);
    expect(result.reconcilableDrift).toContain(
      "scale.app.count: expected 1, got 2",
    );
  });

  it.each([
    [
      "crossed identity",
      (machine) => {
        machine.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
      },
    ],
    [
      "current environment",
      (machine) => {
        machine.config.env = {
          ...storageProxyMachineConfig(machine.config.image).env,
          LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-123-2",
        };
      },
    ],
    [
      "current service",
      (machine) => {
        machine.config.services[0].checks = [
          {
            type: "http",
            interval: "15s",
            timeout: "5s",
            grace_period: "60s",
            method: "GET",
            path: "/healthz",
          },
        ];
      },
    ],
  ])("blocks a prior-image Machine with a %s", (_label, mutate) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage, runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(runtimeImage);
    const result = checkLiveFlyDrift("storage-proxy", {
      rootDir: root,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        if (command === "config show") {
          const live = JSON.parse(canonical(args));
          live.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          return JSON.stringify(live);
        }
        if (command === "machine list") {
          const prior = JSON.parse(canonical(args))[0];
          prior.image_ref = immutableImageRef(legacyImage);
          prior.config = storageProxyRollbackMachineConfig(legacyImage);
          prior.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
          mutate(prior);
          return JSON.stringify([prior]);
        }
        return canonical(args);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /exact prior\/current recovery tuple|environment differs|services differ/,
        ),
      ]),
    );
  });

  it("blocks a third historical digest during exact rolling recovery", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    const thirdImage = `registry.fly.io/leaderbot-fb-image-gen@sha256:${"e".repeat(64)}`;
    const app = manifest.apps["image-gen"];
    app.reviewedRollbackImages.push(thirdImage);
    app.reviewedRollbackConfigs[thirdImage] = structuredClone(
      app.reviewedRollbackConfigs[legacyImage],
    );
    app.reviewedRollbackArtifactKinds[thirdImage] = "migration-bridge";
    app.reviewedRollbackSourceCommits[thirdImage] = "f".repeat(40);
    app.reviewedRollbackImageSchemaPhases[thirdImage] = [
      "0015_base",
      "0016_expand",
    ];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = imageGenFlyState(thirdImage);
    const result = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      expectedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
      allowReviewedRollbackImage: true,
      allowInterruptedScaleCountDrift: true,
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        const value = JSON.parse(canonical(args));
        if (command === "config show") {
          value.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
        } else if (command === "machine list") {
          for (const machine of value) {
            machine.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-124-1";
          }
        }
        return JSON.stringify(value);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("image is not an approved rollback image"),
      ]),
    );
  });

  it("allows only reviewed mixed Machine images during same-job rollback recovery", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { bridgeImage, legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    const result = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly: imageGenFlyState(bridgeImage),
      expectedImage: legacyImage,
      allowReviewedMachineImages: true,
    });
    expect(result.blockingErrors).not.toEqual(
      expect.arrayContaining([
        expect.stringContaining("Machine 10000000000001 image"),
      ]),
    );
  });
});

describe("release-command recovery selector", () => {
  function stagedReleaseRecovery() {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { bridgeImage, legacyImage } = stageImageGenBridge(manifest);
    const rollbackConfig = addReleaseCommandToCapturedImageConfig(
      root,
      manifest,
      legacyImage,
    );
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const options = {
      rootDir: root,
      interruptedDeploymentIdentity: "deploy-124-1",
      capturedPriorIdentity: "deploy-123-2",
      capturedPriorImage: legacyImage,
    };
    return { root, bridgeImage, legacyImage, rollbackConfig, options };
  }

  it("selects at most one exact candidate and one exact rollback release Machine", () => {
    const { root, bridgeImage, legacyImage, rollbackConfig, options } =
      stagedReleaseRecovery();
    const candidate = imageGenReleaseCommandMachine(
      bridgeImage,
      "deploy-124-1",
      {
        root,
        configuredImage:
          "registry.fly.io/leaderbot-fb-image-gen:deployment-01k-test",
      },
    );
    const rollback = imageGenReleaseCommandMachine(
      legacyImage,
      "deploy-123-2",
      {
        root,
        configPath: rollbackConfig,
        id: "b1b2c3d4e5f607",
        state: "destroying",
      },
    );
    rollback.config.guest = { cpu_kind: "shared", cpus: 2, memory_mb: 512 };

    expect(
      classifyRecoveryReleaseCommandMachines(
        "image-gen",
        [
          {
            id: "normal-machine",
            config: { metadata: { fly_process_group: "app" }, env: {} },
          },
          candidate,
          rollback,
        ],
        options,
      ),
    ).toEqual([
      { id: candidate.id, needsDestroy: true },
      { id: rollback.id, needsDestroy: false },
    ]);
  });

  it("returns no destructive target when no release-command Machine exists", () => {
    const { options } = stagedReleaseRecovery();
    expect(
      classifyRecoveryReleaseCommandMachines(
        "image-gen",
        [{ id: "normal", config: { metadata: { fly_process_group: "app" } } }],
        options,
      ),
    ).toEqual([]);
  });

  it("accepts an empty release-command inventory for a config-only predecessor", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    stageImageGenReviewedRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;

    expect(
      classifyRecoveryReleaseCommandMachines("image-gen", [], {
        rootDir: root,
        interruptedDeploymentIdentity: "deploy-32815574535-1",
        capturedPriorIdentity: predecessor.identity,
        capturedPriorImage: predecessor.image,
      }),
    ).toEqual([]);
  });

  it("selects an exact release-command Machine for a config-only predecessor", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    stageImageGenReviewedRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const prior = imageGenReleaseCommandMachine(
      predecessor.image,
      predecessor.identity,
      {
        root,
        configPath: predecessor.path,
        id: "b1b2c3d4e5f607",
      },
    );

    expect(
      classifyRecoveryReleaseCommandMachines("image-gen", [prior], {
        rootDir: root,
        interruptedDeploymentIdentity: "deploy-32815574535-1",
        capturedPriorIdentity: predecessor.identity,
        capturedPriorImage: predecessor.image,
      }),
    ).toEqual([{ id: prior.id, needsDestroy: true }]);
  });

  it("rejects duplicate release Machines for the same exact tuple", () => {
    const { root, bridgeImage, options } = stagedReleaseRecovery();
    const first = imageGenReleaseCommandMachine(bridgeImage, "deploy-124-1", {
      root,
    });
    const second = structuredClone(first);
    second.id = "c1b2c3d4e5f607";

    expect(() =>
      classifyRecoveryReleaseCommandMachines(
        "image-gen",
        [first, second],
        options,
      ),
    ).toThrow("at most one Machine per exact recovery tuple");
  });

  it.each([
    [
      "crossed prior identity",
      (machine) => {
        machine.config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-123-2";
      },
    ],
    [
      "unknown immutable image",
      (machine) => {
        machine.image_ref.digest = `sha256:${"f".repeat(64)}`;
      },
    ],
    [
      "wrong release marker",
      (machine) => {
        machine.config.env.RELEASE_COMMAND = "0";
      },
    ],
    [
      "unreviewed init entrypoint",
      (machine) => {
        machine.config.init.entrypoint = ["/bin/sh"];
      },
    ],
    [
      "mount",
      (machine) => {
        machine.config.mounts = [{ source: "prod", path: "/data" }];
      },
    ],
    [
      "service",
      (machine) => {
        machine.config.services = [{ internal_port: 8080 }];
      },
    ],
    [
      "non-auto-destroy",
      (machine) => {
        machine.config.auto_destroy = false;
      },
    ],
    [
      "mutable restart policy",
      (machine) => {
        machine.config.restart.policy = "always";
      },
    ],
    [
      "registered DNS",
      (machine) => {
        machine.config.dns.skip_registration = false;
      },
    ],
    [
      "wrong pinned flyctl",
      (machine) => {
        machine.config.metadata.fly_flyctl_version = "0.4.86";
      },
    ],
    [
      "unknown MachineConfig field",
      (machine) => {
        machine.config.metrics = { port: 9091 };
      },
    ],
    [
      "wrong region",
      (machine) => {
        machine.region = "iad";
      },
    ],
    [
      "wrong guest",
      (machine) => {
        machine.config.guest.host_dedication_id = "unreviewed-host";
      },
    ],
    [
      "wrong stop timeout",
      (machine) => {
        machine.config.stop_config.timeout = 299_000_000_000;
      },
    ],
    [
      "unrecognized lifecycle",
      (machine) => {
        machine.state = "replacing";
      },
    ],
  ])("rejects an exact-looking release Machine with %s", (_label, mutate) => {
    const { root, bridgeImage, options } = stagedReleaseRecovery();
    const machine = imageGenReleaseCommandMachine(bridgeImage, "deploy-124-1", {
      root,
    });
    mutate(machine);

    expect(() =>
      classifyRecoveryReleaseCommandMachines("image-gen", [machine], options),
    ).toThrow("release-command Machine is not safe to destroy");
  });

  it("rejects a rollback tuple when its captured reviewed config has no release command", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const machine = imageGenReleaseCommandMachine(legacyImage, "deploy-123-2", {
      root,
    });

    expect(() =>
      classifyRecoveryReleaseCommandMachines("image-gen", [machine], {
        rootDir: root,
        interruptedDeploymentIdentity: "deploy-124-1",
        capturedPriorIdentity: "deploy-123-2",
        capturedPriorImage: legacyImage,
      }),
    ).toThrow("outside the exact recovery tuples");
  });
});

describe("versioned recovery data contract", () => {
  it("runs the exact copied recovery controller without repository sibling modules", () => {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "leaderbot-standalone-recovery-"),
    );
    tempDirs.push(root);
    const controller = path.join(
      fs.realpathSync(root),
      "leaderbot-recovery-controller-v1.mjs",
    );
    const protocol = path.join(root, "recovery-protocol.txt");
    fs.copyFileSync(
      path.join(repoRoot, "scripts/validate-production-deployment.mjs"),
      controller,
    );
    fs.writeFileSync(protocol, "v1\n");
    expect(() =>
      execFileSync(
        process.execPath,
        [
          controller,
          "--validate-recovery-protocol",
          protocol,
          "--root-dir",
          repoRoot,
        ],
        { stdio: "pipe" },
      ),
    ).not.toThrow();
    fs.writeFileSync(protocol, "v2\n");
    expect(() =>
      execFileSync(
        process.execPath,
        [
          controller,
          "--validate-recovery-protocol",
          protocol,
          "--root-dir",
          repoRoot,
        ],
        { stdio: "pipe" },
      ),
    ).toThrow();
  });

  it("supports exact recovery protocol v1 and rejects unknown encodings", () => {
    expect(validateRecoveryProtocol("v1\n")).toBe("v1");
    for (const invalid of ["", "v1", "v1\nextra\n", "v2\n"]) {
      expect(() => validateRecoveryProtocol(invalid)).toThrow(
        "Unsupported production recovery protocol",
      );
    }
  });

  it("derives exact bounded scale counts from reviewed interrupted data", () => {
    expect(getReviewedScalePlan("image-gen", repoRoot)).toEqual([
      { process: "app", count: 1 },
      { process: "worker", count: 1 },
    ]);
    expect(getReviewedScalePlan("storage-proxy", repoRoot)).toEqual([
      { process: "app", count: 1 },
    ]);
  });

  it.each([
    [
      "non-integer count",
      (desired) => {
        desired.app.count = "1";
      },
    ],
    [
      "unbounded count",
      (desired) => {
        desired.app.count = 21;
      },
    ],
    [
      "unknown policy field",
      (desired) => {
        desired.app.region = "ams";
      },
    ],
  ])("rejects a recovery scale plan with %s", (_label, mutate) => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    mutate(manifest.apps["storage-proxy"].desiredScale);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(() => getReviewedScalePlan("storage-proxy", root)).toThrow(
      "is not an exact bounded policy",
    );
  });
});

describe("settled production identity", () => {
  const verificationOptions = {
    rootDir: repoRoot,
    repository: "leaderbot/repository",
    token: "test-token",
    sleepImpl: async () => {},
  };

  it.each(["stable", "wrong_image", "changed_watermark"])(
    "executes rollback capture against %s settlement evidence",
    (scenario) => {
      const root = createRepositoryFixture();
      const manifest = JSON.parse(
        fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
      );
      const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
      const initial = {
        target: "image-gen",
        app: "leaderbot-fb-image-gen",
        identity: predecessor.identity,
        expectedImage:
          scenario === "wrong_image" ? "unreviewed-image" : predecessor.image,
        releaseVersion: 374,
        releaseWatermark: "a".repeat(64),
      };
      const confirmed = {
        ...initial,
        releaseWatermark: (scenario === "changed_watermark" ? "b" : "a").repeat(
          64,
        ),
      };
      const workflow = fs.readFileSync(
        path.join(root, ".github/workflows/deploy-production.yml"),
        "utf8",
      );
      const start = workflow.indexOf('          settled_state="$(node');
      const end = workflow.indexOf(
        "\n      - name: Verify settled image-gen predecessor",
        start,
      );
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const releaseDir = path.join(root, "leaderbot-release");
      fs.mkdirSync(releaseDir);
      // Stub transports only; execute the exact checked-in shell/jq/copy logic.
      const script = `
node() {
  case "$2" in
    --settled-live)
      if test -e "$RUNNER_TEMP/settlement-read"; then
        printf '%s\\n' "$CONFIRMED_STATE"
      else
        touch "$RUNNER_TEMP/settlement-read"
        printf '%s\\n' "$INITIAL_STATE"
      fi
      ;;
    --reviewed-restore-config)
      test "$3" = "image-gen"
      test "$4" = "$EXPECTED_IMAGE"
      test "$5" = "$EXPECTED_IDENTITY"
      printf '%s\\n' "$RESTORE_CONFIG"
      ;;
    *) return 1 ;;
  esac
}
fly() { test "$1 $2" = "config validate"; }
rollback_image="$EXPECTED_IMAGE"
${workflow.slice(start, end)}
`;
      const run = () =>
        execFileSync("bash", ["-euo", "pipefail", "-c", script], {
          cwd: root,
          env: {
            PATH: process.env.PATH,
            RUNNER_TEMP: root,
            INITIAL_STATE: JSON.stringify(initial),
            CONFIRMED_STATE: JSON.stringify(confirmed),
            EXPECTED_IMAGE: predecessor.image,
            EXPECTED_IDENTITY: predecessor.identity,
            RESTORE_CONFIG: predecessor.path,
          },
          stdio: "pipe",
        });
      if (scenario !== "stable") {
        expect(run).toThrow();
        return;
      }
      expect(run).not.toThrow();
      expect(
        fs.readFileSync(path.join(releaseDir, "rollback-identity.txt"), "utf8"),
      ).toBe(`${predecessor.identity}\n`);
      expect(
        fs.readFileSync(path.join(releaseDir, "before.fly.toml"), "utf8"),
      ).toBe(fs.readFileSync(path.join(root, predecessor.path), "utf8"));
    },
  );

  it("accepts the exact reviewed settled predecessor", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const app = manifest.apps["image-gen"];
    const predecessor = app.reviewedSettledPredecessor;

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly: imageGenSettledFlyState(
          predecessor.image,
          predecessor.identity,
          root,
          predecessor.path,
          1,
        ),
        ...verificationOptions,
        fetchImpl: async () =>
          jsonResponse(
            canonicalDeploymentRun(
              "image-gen",
              ...predecessor.identity.split("-").slice(1),
            ),
          ),
      }),
    ).resolves.toMatchObject({
      identity: predecessor.identity,
      expectedImage: predecessor.image,
      blockingErrors: [],
      reconcilableDrift: [],
    });
  });

  it.each([
    ["exact predecessor identity", true, false],
    ["another identity", false, false],
    ["strict current configuration", true, true],
  ])(
    "binds same-image payment flag drift to the %s",
    async (_label, exactIdentity, requireCurrentReviewedImage) => {
      const root = createRepositoryFixture();
      const manifest = JSON.parse(
        fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
      );
      const app = manifest.apps["image-gen"];
      const predecessor = app.reviewedSettledPredecessor;
      const flags = [
        "BILLING_NOTIFICATION_PLANE_ENABLED",
        "MOLLIE_BILLING_DRAIN_ENABLED",
        "MOLLIE_RECONCILIATION_ENABLED",
      ];
      // Model the pre-settlement transition explicitly: a dark same-image
      // predecessor and a distinct older rollback, independent of today's pins.
      app.reviewedImage = predecessor.image;
      app.reviewedSourceCommit =
        app.reviewedRollbackSourceCommits[predecessor.image];
      const rollbackImage = `registry.fly.io/${app.app}@sha256:${"e".repeat(64)}`;
      const previousRollbackImage = app.reviewedRollbackImages[0];
      app.reviewedRollbackImages = [rollbackImage];
      for (const field of [
        "reviewedRollbackConfigs",
        "reviewedRollbackArtifactKinds",
        "reviewedRollbackSourceCommits",
        "reviewedRollbackImageSchemaPhases",
      ]) {
        app[field] = { [rollbackImage]: app[field][previousRollbackImage] };
      }
      let predecessorConfig = fs.readFileSync(
        path.join(root, app.config),
        "utf8",
      );
      for (const flag of flags) {
        predecessorConfig = predecessorConfig.replace(
          `${flag} = "true"`,
          `${flag} = "false"`,
        );
      }
      predecessor.path =
        "deploy/production/rollback-configs/fixture-dark-predecessor.toml";
      predecessor.sha256 = createHash("sha256")
        .update(predecessorConfig)
        .digest("hex");
      fs.writeFileSync(path.join(root, predecessor.path), predecessorConfig);
      fs.writeFileSync(
        path.join(root, "deploy/production/apps.json"),
        JSON.stringify(manifest),
      );
      expect(predecessor.image).toBe(app.reviewedImage);
      expect(app.reviewedRollbackImages).not.toContain(predecessor.image);
      for (const flag of flags) {
        expect(checkedInTomlEnv(app.config, root)[flag]).toBe("true");
        expect(checkedInTomlEnv(predecessor.path, root)[flag]).toBe("false");
      }
      const identity = exactIdentity ? predecessor.identity : "deploy-999-1";
      const acceptsPredecessor = exactIdentity && !requireCurrentReviewedImage;
      const result = await checkSettledLiveFlyDrift("image-gen", {
        requireCurrentReviewedImage,
        runFly: imageGenSettledFlyState(
          predecessor.image,
          identity,
          root,
          predecessor.path,
        ),
        ...verificationOptions,
        rootDir: root,
        fetchImpl: async () => {
          expect(acceptsPredecessor).toBe(true);
          return jsonResponse(
            canonicalDeploymentRun(
              "image-gen",
              ...identity.split("-").slice(1),
            ),
          );
        },
      });
      expect(result.identity).toBe(identity);
      expect(result.expectedImage).toBe(app.reviewedImage);
      const errors = [...result.blockingErrors, ...result.reconcilableDrift];
      if (acceptsPredecessor) {
        expect(errors).toEqual([]);
        expect(
          getReviewedRestoreConfig(
            "image-gen",
            app.reviewedImage,
            identity,
            root,
          ),
        ).toBe(predecessor.path);
      } else {
        for (const flag of flags) {
          expect(errors).toEqual(
            expect.arrayContaining([expect.stringContaining(flag)]),
          );
        }
      }
      if (!exactIdentity) {
        expect(() =>
          getReviewedRestoreConfig(
            "image-gen",
            app.reviewedImage,
            identity,
            root,
          ),
        ).toThrow("current image lacks an exact identity-bound restore config");
      }
    },
  );

  it("accepts a reviewed rollback image under another separately verified deployment identity", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const app = manifest.apps["image-gen"];
    const image = app.reviewedRollbackImages[0];
    const configPath = app.reviewedRollbackConfigs[image].path;
    // A later candidate can differ from the currently proven rollback image.
    app.reviewedImage = `registry.fly.io/${app.app}@sha256:${"e".repeat(64)}`;
    fs.writeFileSync(
      path.join(root, "deploy/production/apps.json"),
      JSON.stringify(manifest),
    );
    expect(image).not.toBe(app.reviewedImage);
    const result = await checkSettledLiveFlyDrift("image-gen", {
      runFly: imageGenSettledFlyState(image, "deploy-999-1", root, configPath),
      ...verificationOptions,
      rootDir: root,
      fetchImpl: async () =>
        jsonResponse(canonicalDeploymentRun("image-gen", "999", "1")),
    });

    expect(result).toMatchObject({
      identity: "deploy-999-1",
      expectedImage: image,
      blockingErrors: [],
      reconcilableDrift: [],
    });
  });

  it.each([
    ["missing", undefined],
    ["different", "deploy-33331522917-1"],
  ])(
    "binds a real Fly config with a %s shadow identity to the uniform active Machines",
    async (_label, shadowIdentity) => {
      const root = createRepositoryFixture();
      const manifest = JSON.parse(
        fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
      );
      const app = manifest.apps["image-gen"];
      const predecessor = app.reviewedSettledPredecessor;
      const canonical = imageGenSettledFlyState(
        predecessor.image,
        predecessor.identity,
        root,
        predecessor.path,
        1,
      );

      const result = await checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          const command = args.slice(0, 2).join(" ");
          if (command === "config show") {
            const config = JSON.parse(canonical(args));
            if (shadowIdentity === undefined) {
              delete config.env.LEADERBOT_DEPLOYMENT_IDENTITY;
            } else {
              config.env.LEADERBOT_DEPLOYMENT_IDENTITY = shadowIdentity;
            }
            delete config.deploy.strategy;
            config.env.MOLLIE_TEST_COMMAND_ENABLED = "true";
            return JSON.stringify(config);
          }
          if (command === "machine list") {
            const machines = JSON.parse(canonical(args));
            for (const machine of machines) {
              machine.config.metadata.fly_release_version = "374";
            }
            return JSON.stringify(machines);
          }
          if (command === "releases --app") {
            return JSON.stringify([
              {
                Version: 374,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              {
                Version: 375,
                Status: "failed",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              {
                Version: 376,
                Status: "failed",
                InProgress: false,
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
        ...verificationOptions,
        fetchImpl: async () =>
          jsonResponse(
            canonicalDeploymentRun(
              "image-gen",
              ...predecessor.identity.split("-").slice(1),
            ),
          ),
      });

      expect(result).toMatchObject({
        identity: predecessor.identity,
        expectedImage: predecessor.image,
        blockingErrors: [],
        reconcilableDrift: [],
        releaseWatermark: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
      // The old workflow used the shadow config's identity and could not
      // select the retained restore file, despite uniform healthy Machines.
      expect(() =>
        getReviewedRestoreConfig(
          "image-gen",
          predecessor.image,
          shadowIdentity ?? "none",
          root,
        ),
      ).toThrow("current image lacks an exact identity-bound restore config");
      expect(
        getReviewedRestoreConfig(
          "image-gen",
          result.expectedImage,
          result.identity,
          root,
        ),
      ).toBe(predecessor.path);
    },
  );

  it("changes the settlement watermark when another failed release is observed", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );
    const inspect = (failedVersions) =>
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              ...failedVersions.map((Version) => ({
                Version,
                Status: "failed",
                InProgress: false,
                ImageRef: predecessor.image,
              })),
            ]);
          }
          return canonical(args);
        },
        ...verificationOptions,
        fetchImpl: async () =>
          jsonResponse(
            canonicalDeploymentRun(
              "image-gen",
              ...predecessor.identity.split("-").slice(1),
            ),
          ),
      });

    const first = await inspect([43]);
    const second = await inspect([43, 44]);

    expect(first.releaseVersion).toBe(42);
    expect(second.releaseVersion).toBe(42);
    expect(second.releaseWatermark).not.toBe(first.releaseWatermark);
  });

  it("rejects a failed shadow release that Fly still marks in progress", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              {
                Version: 43,
                Status: "failed",
                InProgress: true,
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("found an in-progress Fly release");
  });

  it("rejects an active Fly release that is still marked in progress", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: true,
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("found an in-progress Fly release");
  });

  it("rejects malformed and duplicate Fly release metadata", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: "false",
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("contains invalid Fly release progress");

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              {
                Version: 42,
                Status: "failed",
                InProgress: false,
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("contains duplicate Fly release versions");

    for (const malformedVersion of [true, ["42"], " 42 "]) {
      await expect(
        checkSettledLiveFlyDrift("image-gen", {
          rootDir: root,
          runFly(args) {
            if (args.slice(0, 2).join(" ") === "releases --app") {
              return JSON.stringify([
                {
                  Version: malformedVersion,
                  Status: "complete",
                  InProgress: false,
                  ImageRef: predecessor.image,
                },
              ]);
            }
            return canonical(args);
          },
        }),
      ).rejects.toThrow("contains an invalid Fly release version");
    }

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("contains invalid Fly release progress");
  });

  it("rejects invalid and duplicate Machine identities before counting scale", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "machine list") {
            const machines = JSON.parse(canonical(args));
            machines[0].id = true;
            return JSON.stringify(machines);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("contains an invalid Fly Machine id");

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "machine list") {
            const machines = JSON.parse(canonical(args));
            machines[1].id = machines[0].id;
            return JSON.stringify(machines);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("contains duplicate Fly Machine ids");
  });

  it("does not synthesize a missing active config identity without a failed release shadow", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    const result = await checkSettledLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly(args) {
        if (args.slice(0, 2).join(" ") === "config show") {
          const config = JSON.parse(canonical(args));
          delete config.env.LEADERBOT_DEPLOYMENT_IDENTITY;
          return JSON.stringify(config);
        }
        return canonical(args);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("deployment identity: expected"),
      ]),
    );
  });

  it("rejects a config identity that disagrees with the uniform active Machines", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          const value = JSON.parse(canonical(args));
          if (args.slice(0, 2).join(" ") === "config show") {
            value.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-999-1";
          }
          return JSON.stringify(value);
        },
      }),
    ).rejects.toThrow(
      "live config deployment identity differs from the settled Machines",
    );
  });

  it("rejects nonuniform deployment identities across active Machines", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          const value = JSON.parse(canonical(args));
          if (args.slice(0, 2).join(" ") === "machine list") {
            value[1].config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-999-1";
          }
          return JSON.stringify(value);
        },
      }),
    ).rejects.toThrow(
      "settled-live preflight requires one uniform Machine deployment identity",
    );
  });

  it("keeps the Mollie test command flag blocking on an active Machine", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    const result = await checkSettledLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly(args) {
        const value = JSON.parse(canonical(args));
        if (args.slice(0, 2).join(" ") === "machine list") {
          value[0].config.env.MOLLIE_TEST_COMMAND_ENABLED = "true";
        }
        return JSON.stringify(value);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([expect.stringContaining("environment differs")]),
    );
  });

  it("keeps the Mollie test command flag blocking in the active Fly config", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    const result = await checkSettledLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly(args) {
        const value = JSON.parse(canonical(args));
        if (args.slice(0, 2).join(" ") === "config show") {
          value.env.MOLLIE_TEST_COMMAND_ENABLED = "true";
        }
        return JSON.stringify(value);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("env.MOLLIE_TEST_COMMAND_ENABLED"),
      ]),
    );
  });

  it("rejects a successful newer release until every active Machine is bound to it", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly(args) {
          if (args.slice(0, 2).join(" ") === "releases --app") {
            return JSON.stringify([
              {
                Version: 42,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
              {
                Version: 43,
                Status: "complete",
                InProgress: false,
                ImageRef: predecessor.image,
              },
            ]);
          }
          return canonical(args);
        },
      }),
    ).rejects.toThrow("is not bound to the active Fly release");
  });

  it("rejects arbitrary deploy drift when Fly omits only the transient strategy", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    const canonical = imageGenSettledFlyState(
      predecessor.image,
      predecessor.identity,
      root,
      predecessor.path,
    );

    const result = await checkSettledLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly(args) {
        const value = JSON.parse(canonical(args));
        if (args.slice(0, 2).join(" ") === "config show") {
          delete value.deploy.strategy;
          value.deploy.release_command = "node unreviewed.cjs";
        }
        return JSON.stringify(value);
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("deploy.release_command"),
      ]),
    );
  });

  it("rejects a changed reviewed predecessor before checking live drift", async () => {
    const root = createRepositoryFixture();
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
    );
    const predecessor = manifest.apps["image-gen"].reviewedSettledPredecessor;
    fs.appendFileSync(path.join(root, predecessor.path), "\n");

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly: imageGenSettledFlyState(
          predecessor.image,
          predecessor.identity,
          root,
          predecessor.path,
        ),
      }),
    ).rejects.toThrow("reviewed settled predecessor hash does not match");
  });

  it("accepts only the exact completed successful same-target deploy attempt", async () => {
    const calls = [];
    const result = await verifySettledBaseline("image-gen", "deploy-123-2", {
      ...verificationOptions,
      async fetchImpl(url) {
        calls.push(String(url));
        return jsonResponse(canonicalDeploymentRun("image-gen"));
      },
    });

    expect(result).toMatchObject({
      identity: "deploy-123-2",
      runId: "123",
      runAttempt: "2",
      runNumber: 40,
    });
    expect(calls).toEqual([
      "https://api.github.com/repos/leaderbot/repository/actions/runs/123/attempts/2",
    ]);
  });

  it("accepts only a canonical in-progress candidate newer than the settled live run", async () => {
    const runs = new Map([
      [
        "200/attempts/1",
        canonicalDeploymentRun("storage-proxy", "200", "1", {
          run_number: 51,
          status: "in_progress",
          conclusion: null,
          head_sha: "b".repeat(40),
        }),
      ],
      [
        "100/attempts/2",
        canonicalDeploymentRun("storage-proxy", "100", "2", {
          run_number: 50,
        }),
      ],
    ]);
    const fetchImpl = async (url) => {
      const key = String(url)
        .match(/runs\/(\d+)\/attempts\/(\d+)/)
        .slice(1)
        .join("/attempts/");
      return jsonResponse(runs.get(key));
    };

    await expect(
      verifyDeploymentCandidate(
        "storage-proxy",
        "deploy-100-2",
        "deploy-200-1",
        {
          ...verificationOptions,
          expectedSourceSha: "b".repeat(40),
          fetchImpl,
        },
      ),
    ).resolves.toMatchObject({ runNumber: 51 });
  });

  it("rejects an older queued candidate after a newer live release", async () => {
    const fetchImpl = async (url) => {
      const candidate = String(url).includes("/runs/100/");
      return jsonResponse(
        canonicalDeploymentRun(
          "image-gen",
          candidate ? "100" : "200",
          "1",
          candidate
            ? {
                run_number: 49,
                status: "in_progress",
                conclusion: null,
                head_sha: "b".repeat(40),
              }
            : { run_number: 50 },
        ),
      );
    };
    await expect(
      verifyDeploymentCandidate("image-gen", "deploy-200-1", "deploy-100-1", {
        ...verificationOptions,
        expectedSourceSha: "b".repeat(40),
        fetchImpl,
      }),
    ).rejects.toThrow("is not newer than live");
  });

  it("accepts only a higher attempt of the same run number", async () => {
    const fetchImpl = async (url) => {
      const candidate = String(url).includes("attempts/3");
      return jsonResponse(
        canonicalDeploymentRun("gateway", "100", candidate ? "3" : "2", {
          run_number: 50,
          ...(candidate
            ? {
                status: "in_progress",
                conclusion: null,
                head_sha: "b".repeat(40),
              }
            : {}),
        }),
      );
    };
    await expect(
      verifyDeploymentCandidate("gateway", "deploy-100-2", "deploy-100-3", {
        ...verificationOptions,
        expectedSourceSha: "b".repeat(40),
        fetchImpl,
      }),
    ).resolves.toMatchObject({ runNumber: 50 });
    await expect(
      verifyDeploymentCandidate("gateway", "deploy-100-2", "deploy-101-1", {
        ...verificationOptions,
        expectedSourceSha: "b".repeat(40),
        fetchImpl: async (url) => {
          if (String(url).includes("/runs/100/")) {
            return jsonResponse(
              canonicalDeploymentRun("gateway", "100", "2", { run_number: 50 }),
            );
          }
          return jsonResponse(
            canonicalDeploymentRun("gateway", "101", "1", {
              run_number: 50,
              status: "in_progress",
              conclusion: null,
              head_sha: "b".repeat(40),
            }),
          );
        },
      }),
    ).rejects.toThrow("is not newer than live");
  });

  it("rejects a candidate whose canonical run does not match the exact source SHA", async () => {
    const fetchImpl = async (url) =>
      jsonResponse(
        String(url).includes("/runs/200/")
          ? canonicalDeploymentRun("storage-proxy", "200", "1", {
              run_number: 51,
              status: "in_progress",
              conclusion: null,
              head_sha: "c".repeat(40),
            })
          : canonicalDeploymentRun("storage-proxy", "100", "2", {
              run_number: 50,
            }),
      );
    await expect(
      verifyDeploymentCandidate(
        "storage-proxy",
        "deploy-100-2",
        "deploy-200-1",
        {
          ...verificationOptions,
          expectedSourceSha: "b".repeat(40),
          fetchImpl,
        },
      ),
    ).rejects.toThrow("not the exact in-progress deployment candidate");
  });

  it.each([
    ["failed", { conclusion: "failure" }],
    ["in progress", { status: "in_progress", conclusion: null }],
    ["wrong workflow", { path: ".github/workflows/main.yml" }],
    ["wrong branch", { head_branch: "feature" }],
    ["wrong event", { event: "push" }],
    ["wrong target title", { display_title: "Deploy gateway to production" }],
    ["wrong attempt", { run_attempt: 3 }],
  ])("rejects a %s predecessor", async (_label, override) => {
    await expect(
      verifySettledBaseline("image-gen", "deploy-123-2", {
        ...verificationOptions,
        maxAttempts: 1,
        fetchImpl: async () =>
          jsonResponse(
            canonicalDeploymentRun("image-gen", "123", "2", override),
          ),
      }),
    ).rejects.toThrow();
  });

  it("rejects legacy rollback and unknown identities without a network call", async () => {
    let calls = 0;
    for (const identity of ["rollback-123-2", "deploy-123", "unknown"]) {
      await expect(
        verifySettledBaseline("image-gen", identity, {
          ...verificationOptions,
          fetchImpl: async () => {
            calls += 1;
            return jsonResponse({});
          },
        }),
      ).rejects.toThrow("none or an exact deploy run identity");
    }
    expect(calls).toBe(0);
  });

  it("retries a transient null conclusion but remains fail closed", async () => {
    let calls = 0;
    await expect(
      verifySettledBaseline("image-gen", "deploy-123-2", {
        ...verificationOptions,
        maxAttempts: 2,
        fetchImpl: async () => {
          calls += 1;
          return jsonResponse(
            calls === 1
              ? canonicalDeploymentRun("image-gen", "123", "2", {
                  status: "in_progress",
                  conclusion: null,
                })
              : canonicalDeploymentRun("image-gen"),
          );
        },
      }),
    ).resolves.toMatchObject({ identity: "deploy-123-2" });
    expect(calls).toBe(2);
  });

  it("accepts supersession only by higher run number or a higher retry attempt", async () => {
    const runs = new Map([
      [
        "200/attempts/1",
        canonicalDeploymentRun("storage-proxy", "200", "1", { run_number: 51 }),
      ],
      [
        "100/attempts/2",
        canonicalDeploymentRun("storage-proxy", "100", "2", {
          run_number: 50,
          conclusion: "failure",
        }),
      ],
      [
        "100/attempts/3",
        canonicalDeploymentRun("storage-proxy", "100", "3", { run_number: 50 }),
      ],
    ]);
    const fetchImpl = async (url) => {
      const key = String(url)
        .match(/runs\/(\d+)\/attempts\/(\d+)/)
        .slice(1)
        .join("/attempts/");
      return jsonResponse(runs.get(key));
    };

    await expect(
      verifySettledBaseline("storage-proxy", "deploy-200-1", {
        ...verificationOptions,
        fetchImpl,
        supersedesIdentity: "deploy-100-2",
      }),
    ).resolves.toMatchObject({ runNumber: 51 });
    await expect(
      verifySettledBaseline("storage-proxy", "deploy-100-3", {
        ...verificationOptions,
        fetchImpl,
        supersedesIdentity: "deploy-100-2",
      }),
    ).resolves.toMatchObject({ runAttempt: "3" });
  });

  it("rejects a larger run id when its canonical run number is not newer", async () => {
    const fetchImpl = async (url) => {
      const isCurrent = String(url).includes("/runs/200/");
      return jsonResponse(
        canonicalDeploymentRun(
          "gateway",
          isCurrent ? "200" : "100",
          isCurrent ? "1" : "2",
          {
            run_number: isCurrent ? 49 : 50,
            conclusion: isCurrent ? "success" : "failure",
          },
        ),
      );
    };
    await expect(
      verifySettledBaseline("gateway", "deploy-200-1", {
        ...verificationOptions,
        fetchImpl,
        supersedesIdentity: "deploy-100-2",
      }),
    ).rejects.toThrow("is not newer than");
  });

  it("allows none only for the exact manifest-approved first trusted image", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await expect(
      verifySettledBaseline("image-gen", "none", {
        rootDir: root,
        expectedImage: legacyImage,
      }),
    ).resolves.toMatchObject({ bootstrap: true });
    await expect(
      verifySettledBaseline("image-gen", "none", {
        rootDir: root,
        expectedImage: manifest.apps["image-gen"].reviewedImage,
      }),
    ).rejects.toThrow("no manifest-approved first trusted bootstrap");
  });

  it("validates a newer approval commit with an independently attested build commit", async () => {
    const fixture = storageSuccessorFixture();
    const parent = fs.mkdtempSync(
      path.join(os.tmpdir(), "leaderbot-successor-source-"),
    );
    tempDirs.push(parent);
    const destination = path.join(parent, "approved");

    await expect(
      materializeSuccessorSourceRoot(
        "storage-proxy",
        "deploy-200-1",
        "deploy-100-2",
        destination,
        {
          repository: "leaderbot/repository",
          token: "test-token",
          sleepImpl: async () => {},
          fetchImpl: fixture.fetchImpl,
        },
      ),
    ).resolves.toMatchObject({
      identity: "deploy-200-1",
      sourceSha: fixture.approvalCommit,
      rootDir: destination,
    });

    const writtenManifest = JSON.parse(
      fs.readFileSync(
        path.join(destination, "deploy/production/apps.json"),
        "utf8",
      ),
    );
    expect(writtenManifest.apps["storage-proxy"].reviewedSourceCommit).toBe(
      fixture.sourceCommit,
    );
    expect(fixture.sourceCommit).not.toBe(fixture.approvalCommit);
    expect(
      fixture.calls
        .filter((url) => url.pathname.includes("/contents/"))
        .every((url) => url.searchParams.get("ref") === fixture.approvalCommit),
    ).toBe(true);
    expect(
      new Set(
        fixture.calls
          .filter((url) => url.pathname.includes("/actions/workflows/"))
          .map((url) => url.searchParams.get("head_sha")),
      ),
    ).toEqual(new Set([fixture.sourceCommit, fixture.approvalCommit]));
  });

  it("rejects successor manifests without exact reviewed artifact provenance", async () => {
    const fixture = storageSuccessorFixture(({ app }) => {
      app.reviewedSourceCommit = null;
    });
    const parent = fs.mkdtempSync(
      path.join(os.tmpdir(), "leaderbot-successor-provenance-"),
    );
    tempDirs.push(parent);

    await expect(
      materializeSuccessorSourceRoot(
        "storage-proxy",
        "deploy-200-1",
        "deploy-100-2",
        path.join(parent, "rejected"),
        {
          repository: "leaderbot/repository",
          token: "test-token",
          sleepImpl: async () => {},
          fetchImpl: fixture.fetchImpl,
        },
      ),
    ).rejects.toThrow("lacks an exact reviewed source commit");
  });

  it("rejects a successor whose artifact source has not passed current required CI", async () => {
    const fixture = storageSuccessorFixture();
    const baseFetch = fixture.fetchImpl;
    fixture.fetchImpl = async (input) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/actions/workflows/")) {
        return jsonResponse({ workflow_runs: [] });
      }
      return baseFetch(input);
    };
    const parent = fs.mkdtempSync(
      path.join(os.tmpdir(), "leaderbot-successor-ci-"),
    );
    tempDirs.push(parent);

    await expect(
      materializeSuccessorSourceRoot(
        "storage-proxy",
        "deploy-200-1",
        "deploy-100-2",
        path.join(parent, "rejected"),
        {
          repository: "leaderbot/repository",
          token: "test-token",
          sleepImpl: async () => {},
          fetchImpl: fixture.fetchImpl,
        },
      ),
    ).rejects.toThrow("has no successful main push run");
  });

  it("requires a successor to run its exact current reviewed image and config", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(legacyImage);

    await expect(
      checkSettledLiveFlyDrift("storage-proxy", {
        rootDir: root,
        requireCurrentReviewedImage: true,
        expectedSourceSha: "d".repeat(40),
        repository: "leaderbot/repository",
        token: "test-token",
        runFly(args) {
          const value = JSON.parse(canonical(args));
          if (args.slice(0, 2).join(" ") === "config show") {
            value.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-200-1";
          } else if (args.slice(0, 2).join(" ") === "machine list") {
            value[0].config.env.LEADERBOT_DEPLOYMENT_IDENTITY = "deploy-200-1";
          }
          return JSON.stringify(value);
        },
        fetchImpl: async () =>
          jsonResponse(
            canonicalDeploymentRun("storage-proxy", "200", "1", {
              head_sha: "d".repeat(40),
            }),
          ),
      }),
    ).rejects.toThrow(
      "successor live image is not the exact reviewed image from its source",
    );
  });

  it("rejects a successor identity and image paired with a rollback configuration", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { runtimeImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const canonical = storageProxyFlyState(runtimeImage);

    const result = await checkSettledLiveFlyDrift("storage-proxy", {
      rootDir: root,
      requireCurrentReviewedImage: true,
      expectedSourceSha: "d".repeat(40),
      repository: "leaderbot/repository",
      token: "test-token",
      runFly(args) {
        const command = args.slice(0, 2).join(" ");
        const value = JSON.parse(canonical(args));
        if (command === "config show") {
          value.env = { LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-200-1" };
          value.processes = {};
          value.http_service.checks = [];
        } else if (command === "machine list") {
          value[0].config.init = {};
          value[0].config.env = {
            FLY_PROCESS_GROUP: "app",
            PRIMARY_REGION: "ams",
            LEADERBOT_DEPLOYMENT_IDENTITY: "deploy-200-1",
          };
          value[0].config.services[0].checks = [];
        }
        return JSON.stringify(value);
      },
      fetchImpl: async () => {
        throw new Error("drift must block before identity trust is consulted");
      },
    });

    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("env.STORAGE_OPERATION_TIMEOUT_MS"),
        expect.stringContaining("live process commands"),
        expect.stringContaining("init command"),
      ]),
    );
  });

  it("accepts only the exact known image-gen legacy predecessor for the first trusted bootstrap", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await expect(
      checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly: imageGenLegacyBootstrapFlyState(legacyImage),
      }),
    ).resolves.toMatchObject({
      identity: "none",
      expectedImage: legacyImage,
      blockingErrors: [],
      reconcilableDrift: [],
      acceptedBootstrapDrift: expect.arrayContaining([
        expect.stringContaining("legacy cost limits will be tightened"),
        expect.stringContaining("legacy worker standby will be reconciled"),
      ]),
    });
  });

  it("accepts a byte-exact copied rollback config during the first trusted bootstrap", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const reviewedConfig = getReviewedRollbackConfig(
      "image-gen",
      legacyImage,
      root,
    );
    const copiedConfig = path.join(root, "before.fly.toml");
    fs.copyFileSync(path.join(root, reviewedConfig), copiedConfig);

    const result = checkLiveFlyDrift("image-gen", {
      rootDir: root,
      runFly: imageGenLegacyBootstrapFlyState(legacyImage),
      expectedImage: legacyImage,
      configPath: copiedConfig,
      expectedDeploymentIdentity: "none",
      allowFirstTrustedBootstrapDrift: true,
    });

    expect(result.blockingErrors).toEqual([]);
  });

  it("rejects a modified copied rollback config during the first trusted bootstrap", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageImageGenBridge(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const reviewedConfig = getReviewedRollbackConfig(
      "image-gen",
      legacyImage,
      root,
    );
    const copiedConfig = path.join(root, "before.fly.toml");
    fs.copyFileSync(path.join(root, reviewedConfig), copiedConfig);
    fs.appendFileSync(copiedConfig, "\n");

    expect(() =>
      checkLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly: imageGenLegacyBootstrapFlyState(legacyImage),
        expectedImage: legacyImage,
        configPath: copiedConfig,
        expectedDeploymentIdentity: "none",
        allowFirstTrustedBootstrapDrift: true,
      }),
    ).toThrow(
      "first trusted bootstrap drift requires the exact reviewed image-gen legacy predecessor",
    );
  });

  it.each([
    [
      "an extra environment change",
      ({ machines }) => {
        machines[0].config.env.MOLLIE_BILLING_ENABLED = "true";
      },
      "environment differs",
    ],
    [
      "a mounted volume",
      ({ machines }) => {
        machines[0].config.mounts = [{ volume: "unknown", path: "/data" }];
      },
      "mounts differ",
    ],
    [
      "a malformed standby",
      ({ machines }) => {
        machines[3].config.standbys = ["missing-worker"];
      },
      "invalid legacy standby binding",
    ],
  ])(
    "rejects first-bootstrap drift with %s",
    async (_label, mutate, message) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const { legacyImage } = stageImageGenBridge(manifest);
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      const result = await checkSettledLiveFlyDrift("image-gen", {
        rootDir: root,
        runFly: imageGenLegacyBootstrapFlyState(legacyImage, mutate),
      });
      expect(result.blockingErrors).toEqual(
        expect.arrayContaining([expect.stringContaining(message)]),
      );
    },
  );

  it("accepts only the exact storage-proxy legacy predecessor for its first trusted rollout", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    const result = await checkSettledLiveFlyDrift("storage-proxy", {
      rootDir: root,
      runFly: storageProxyLegacyBootstrapFlyState(legacyImage),
    });

    expect(result).toMatchObject({
      identity: "none",
      expectedImage: legacyImage,
      blockingErrors: [],
      reconcilableDrift: [],
    });
    expect(result.acceptedBootstrapDrift).toHaveLength(4);
    expect(result.acceptedBootstrapDrift).toEqual(
      expect.arrayContaining([
        expect.stringContaining("transient rolling deploy strategy"),
        expect.stringContaining("sole app HTTP service process group"),
        expect.stringContaining("auto-stop stop as boolean true"),
        expect.stringContaining("exact reviewed legacy flyctl version"),
      ]),
    );
  });

  it.each([
    ["null", null],
    ["an empty object", {}],
    ["the explicit rolling strategy", { strategy: "rolling" }],
  ])(
    "accepts %s as a canonical storage deploy representation",
    async (_label, deploy) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const { legacyImage } = stageStorageProxyRuntime(manifest);
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      const result = await checkSettledLiveFlyDrift("storage-proxy", {
        rootDir: root,
        runFly: storageProxyLegacyBootstrapFlyState(legacyImage, ({ live }) => {
          live.deploy = deploy;
        }),
      });
      expect(result.blockingErrors).toEqual([]);
      expect(result.reconcilableDrift).toEqual([]);
    },
  );

  it.each([
    [
      "a different legacy flyctl version",
      ({ machines }) => {
        machines[0].config.metadata.fly_flyctl_version = "0.4.37";
      },
      "reviewed legacy or pinned flyctl version",
    ],
    [
      "a different legacy development build",
      ({ machines }) => {
        machines[0].config.metadata.fly_flyctl_version =
          "2026.8.27-dev.1787839286";
      },
      "reviewed legacy or pinned flyctl version",
    ],
    [
      "a non-string flyctl version",
      ({ machines }) => {
        machines[0].config.metadata.fly_flyctl_version = [
          "2026.8.27-dev.1787839287",
        ];
      },
      "reviewed legacy or pinned flyctl version",
    ],
    [
      "missing app process proof",
      ({ machines }) => {
        delete machines[0].config.metadata.fly_process_group;
      },
      "one exact started app Machine",
    ],
    [
      "a non-rolling deploy strategy",
      ({ live }) => {
        live.deploy = { strategy: "immediate" };
      },
      "deploy.strategy",
    ],
    ...[
      ["an array deploy value", []],
      ["a numeric deploy value", 0],
      ["a string deploy value", ""],
      ["a boolean deploy value", false],
    ].map(([label, value]) => [
      label,
      ({ live }) => {
        live.deploy = value;
      },
      "deploy.strategy",
    ]),
    [
      "a different auto-stop policy",
      ({ live }) => {
        live.http_service.auto_stop_machines = "suspend";
      },
      "http_service.auto_stop_machines",
    ],
    [
      "an extra environment value",
      ({ live }) => {
        live.env = { STORAGE_UNREVIEWED: "true" };
      },
      "env.STORAGE_UNREVIEWED",
    ],
    [
      "an extra Machine",
      ({ machines }) => {
        machines.push(structuredClone(machines[0]));
        machines[1].id = "eeeeeeeeeeeeee";
      },
      "one exact started app Machine",
    ],
    [
      "an unexpected mount",
      ({ machines }) => {
        machines[0].config.mounts = [
          { source: "unexpected", destination: "/data" },
        ];
      },
      "mounts differ",
    ],
    [
      "a different service port",
      ({ live }) => {
        live.http_service.internal_port = 9999;
      },
      "http_service.internal_port",
    ],
  ])(
    "rejects storage-proxy first-bootstrap drift with %s",
    async (_label, mutate, message) => {
      const root = createRepositoryFixture();
      const manifestPath = path.join(root, "deploy/production/apps.json");
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const { legacyImage } = stageStorageProxyRuntime(manifest);
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      const result = await checkSettledLiveFlyDrift("storage-proxy", {
        rootDir: root,
        runFly: storageProxyLegacyBootstrapFlyState(legacyImage, mutate),
      });
      expect([...result.blockingErrors, ...result.reconcilableDrift]).toEqual(
        expect.arrayContaining([expect.stringContaining(message)]),
      );
    },
  );

  it("removes the storage-proxy legacy allowance after runtime deployment", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    manifest.apps["storage-proxy"].artifactTransition.state =
      "runtime_deployed";
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    const result = await checkSettledLiveFlyDrift("storage-proxy", {
      rootDir: root,
      runFly: storageProxyLegacyBootstrapFlyState(legacyImage),
    });

    expect(result.acceptedBootstrapDrift).toEqual([]);
    expect(result.blockingErrors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("was not reconciled by pinned flyctl"),
      ]),
    );
  });

  it("rejects a modified storage-proxy rollback profile for bootstrap drift", () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const reviewedConfig = getReviewedRollbackConfig(
      "storage-proxy",
      legacyImage,
      root,
    );
    const copiedConfig = path.join(root, "storage-before.fly.toml");
    fs.copyFileSync(path.join(root, reviewedConfig), copiedConfig);
    fs.appendFileSync(copiedConfig, "\n");

    expect(() =>
      checkLiveFlyDrift("storage-proxy", {
        rootDir: root,
        runFly: storageProxyLegacyBootstrapFlyState(legacyImage),
        expectedImage: legacyImage,
        configPath: copiedConfig,
        expectedDeploymentIdentity: "none",
        allowStorageProxyFirstTrustedBootstrapDrift: true,
      }),
    ).toThrow(
      "storage-proxy first trusted bootstrap drift requires the exact reviewed legacy predecessor",
    );
  });

  it("validates the exact reviewed live rollback image and config during upgrade preflight", async () => {
    const root = createRepositoryFixture();
    const manifestPath = path.join(root, "deploy/production/apps.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const { legacyImage } = stageStorageProxyRuntime(manifest);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await expect(
      checkSettledLiveFlyDrift("storage-proxy", {
        rootDir: root,
        runFly(args) {
          const canonical = storageProxyFlyState(legacyImage);
          const command = args.slice(0, 2).join(" ");
          if (command === "machine list") {
            const machines = JSON.parse(canonical(args));
            machines[0].config.init = {};
            machines[0].config.env = {
              FLY_PROCESS_GROUP: "app",
              PRIMARY_REGION: "ams",
            };
            machines[0].config.services[0].checks = [];
            return JSON.stringify(machines);
          }
          if (command !== "config show") {
            return canonical(args);
          }
          const live = JSON.parse(canonical(args));
          live.env = {};
          live.processes = {};
          live.http_service.checks = [];
          return JSON.stringify(live);
        },
      }),
    ).resolves.toMatchObject({
      identity: "none",
      expectedImage: legacyImage,
      blockingErrors: [],
      reconcilableDrift: [],
    });
  });
});

describe("Meta callback contract", () => {
  it("accepts the canonical image-gen Page callback without drift", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () =>
        metaResponse("https://leaderbot-fb-image-gen.fly.dev/facebook/webhook"),
    });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("rejects the retired personal OpenClaw gateway Page callback", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () =>
        metaResponse(
          "https://leaderbot-openclaw-gateway.fly.dev/facebook/webhook",
        ),
    });

    expect(result.errors).toContain("page uses an unreviewed callback");
    expect(result.warnings).toEqual([]);
  });

  it("rejects an unreviewed callback host", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () => metaResponse("https://unexpected.example/webhook"),
    });

    expect(result.errors).toContain("page uses an unreviewed callback");
  });

  it("rejects an unreviewed subscription object", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () =>
        metaResponse(
          "https://leaderbot-fb-image-gen.fly.dev/facebook/webhook",
          (data) => [
            ...data,
            {
              object: "instagram",
              active: true,
              callback_url: "https://unexpected.example/instagram",
              fields: ["messages"],
            },
          ],
        ),
    });

    expect(result.errors).toContain(
      "Unreviewed Meta subscription object instagram",
    );
  });

  it("requires reaction events for the released Messenger social flow", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () =>
        metaResponse(
          "https://leaderbot-fb-image-gen.fly.dev/facebook/webhook",
          (data) =>
            data.map((subscription) =>
              subscription.object === "page"
                ? {
                    ...subscription,
                    fields: subscription.fields.filter(
                      (field) => field !== "message_reactions",
                    ),
                  }
                : subscription,
            ),
        ),
    });
    expect(result.errors).toContain(
      "page is missing required field message_reactions",
    );
  });

  it("rejects an unreviewed subscription field", async () => {
    const result = await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async () =>
        metaResponse(
          "https://leaderbot-fb-image-gen.fly.dev/facebook/webhook",
          (data) =>
            data.map((subscription) =>
              subscription.object === "page"
                ? { ...subscription, fields: [...subscription.fields, "feed"] }
                : subscription,
            ),
        ),
    });

    expect(result.errors).toContain("page uses unreviewed field feed");
  });

  it("adds a timeout signal to the Meta request", async () => {
    let requestInit;
    await checkMetaCallbacks({
      rootDir: repoRoot,
      appId: "test-app",
      appSecret: "test-secret",
      fetchImpl: async (_url, init) => {
        requestInit = init;
        return metaResponse(
          "https://leaderbot-fb-image-gen.fly.dev/facebook/webhook",
        );
      },
    });

    expect(requestInit.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports an HTTP error before attempting to parse a non-JSON body", async () => {
    await expect(
      checkMetaCallbacks({
        rootDir: repoRoot,
        appId: "test-app",
        appSecret: "test-secret",
        fetchImpl: async () => ({
          ok: false,
          status: 503,
          async json() {
            throw new SyntaxError("not JSON");
          },
        }),
      }),
    ).rejects.toThrow("Meta callback query failed (503)");
  });
});
