#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SHA_PATTERN = /^[a-f0-9]{40}$/;
const IMAGE_GEN_CREDIT_DATABASE_CONTROL_PATHS = new Set([
  ".github/workflows/database-inventory-diagnostic.yml",
  ".github/workflows/enable-image-gen-test-payments.yml",
  "scripts/image-gen-test-payment-operator.mjs",
  "scripts/image-gen-test-payment-operator.test.mjs",
  ".github/workflows/cleanup-image-gen-migration-super.yml",
  ".github/workflows/retire-image-gen-credit-provisioners.yml",
  ".github/workflows/image-gen-schema-transition.yml",
  "scripts/fly-restore-probe-status.mjs",
  "scripts/fly-restore-probe-status.test.mjs",
  "scripts/image-gen-migration-super-cleanup-evidence.mjs",
  "scripts/image-gen-migration-super-cleanup-evidence.test.mjs",
  "scripts/image-gen-credit-migration-principal-repair-contract.mjs",
  "scripts/image-gen-credit-migration-principal-repair-contract.test.mjs",
  "scripts/repair-image-gen-credit-migration-principal.mjs",
  "scripts/retire-image-gen-repair-exec-token.mjs",
  "scripts/retire-image-gen-repair-exec-token.test.mjs",
  "scripts/validate-production-deployment.mjs",
  "scripts/validate-production-deployment.test.mjs",
  "scripts/image-gen-credit-test-proof.mjs",
  "scripts/image-gen-credit-test-proof.test.mjs",
  "scripts/image-gen-test-payment-activation-audit.mjs",
  "scripts/image-gen-test-payment-activation-audit.test.mjs",
  "scripts/credit-test-session-inventory.mjs",
  "scripts/credit-test-session-inventory.test.mjs",
  "scripts/credit-test-session-inventory.mysql.test.mjs",
  "scripts/image-gen-credit-provisioner-bootstrap-contract.mjs",
  "scripts/image-gen-credit-provisioner-bootstrap-contract.test.mjs",
  "scripts/provision-image-gen-credit-provisioner.mjs",
  "scripts/provision-image-gen-credit-provisioner.test.mjs",
  "scripts/retire-image-gen-credit-provisioners.mjs",
  "scripts/retire-image-gen-credit-provisioners.test.mjs",
]);

function normalizedPath(value) {
  return String(value).replaceAll("\\", "/").replace(/^\.\//, "");
}

function isImageGenDocumentationPath(file) {
  return file === "apps/image-gen/README.md";
}

export function classifyCiChanges(changedPaths) {
  const paths = changedPaths.map(normalizedPath).filter(Boolean);
  const classifierChanged = paths.includes("scripts/classify-ci-changes.mjs");
  const imageGen =
    classifierChanged ||
    paths.some((file) => IMAGE_GEN_CREDIT_DATABASE_CONTROL_PATHS.has(file)) ||
    paths.some(
      (file) =>
        (file.startsWith("apps/image-gen/") &&
          !isImageGenDocumentationPath(file)) ||
        file === ".github/workflows/image-gen-ci.yml",
    );
  const migration =
    classifierChanged ||
    paths.some((file) => IMAGE_GEN_CREDIT_DATABASE_CONTROL_PATHS.has(file)) ||
    paths.some(
      (file) =>
        (file.startsWith("apps/image-gen/") &&
          !isImageGenDocumentationPath(file) &&
          !file.startsWith("apps/image-gen/storage-proxy/")) ||
        file === ".github/workflows/image-gen-migration-smoke.yml" ||
        file === "scripts/image-gen-migration-smoke-workflow.test.mjs",
    );
  return { imageGen, migration };
}

export function changedPathsFromGit({
  head = process.env.GITHUB_SHA?.trim() ?? "",
  base = process.env.CI_BASE_SHA?.trim() ?? "",
  run = spawnSync,
} = {}) {
  if (
    !SHA_PATTERN.test(head) ||
    !SHA_PATTERN.test(base) ||
    base === "0".repeat(40)
  ) {
    return undefined;
  }
  const result = run(
    "git",
    ["diff", "--no-renames", "--name-only", "-z", base, head],
    {
      encoding: "buffer",
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `Could not classify CI changes between ${base} and ${head}: ${result.stderr.toString("utf8").trim()}`,
    );
  }
  return result.stdout.toString("utf8").split("\0").filter(Boolean);
}

function writeGithubOutput(classification) {
  const outputPath = process.env.GITHUB_OUTPUT?.trim();
  if (!outputPath) {
    throw new Error("GITHUB_OUTPUT is required when classifying CI changes");
  }
  fs.appendFileSync(
    outputPath,
    `image_gen=${classification.imageGen}\nmigration=${classification.migration}\n`,
    "utf8",
  );
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  const changedPaths = changedPathsFromGit();
  // Missing or unusable event ancestry fails safe by running both expensive suites.
  writeGithubOutput(
    changedPaths === undefined
      ? { imageGen: true, migration: true }
      : classifyCiChanges(changedPaths),
  );
}
