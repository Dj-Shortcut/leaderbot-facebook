import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const script = fileURLToPath(import.meta.url);
const root = path.dirname(path.dirname(script));
const recipe = path.join(root, "deploy/production/ordinary-messenger-handoff");
export const materials = JSON.parse(
  readFileSync(path.join(recipe, "source.json"), "utf8"),
);
const app = JSON.parse(
  readFileSync(path.join(root, "deploy/production/apps.json"), "utf8"),
).apps["image-gen"];

export function assertReviewedBase(contract, repoApp) {
  const prior = repoApp.reviewedSettledPredecessor;
  if (
    prior?.identity !== contract.baseDeployment ||
    prior.image !== contract.baseImage ||
    repoApp.reviewedRollbackSourceCommits[contract.baseImage] !==
      contract.baseCommit ||
    repoApp.reviewedRollbackArtifactKinds[contract.baseImage] !== "runtime" ||
    !repoApp.reviewedRollbackImages.includes(contract.baseImage)
  ) {
    throw Error("The precise production predecessor is not reviewed");
  }
}

// Input is the output of the existing settled-live verification of the Machines,
// their release, deployment history and reviewed configuration.
export function assertLiveBase(contract, live) {
  if (
    live.target !== "image-gen" ||
    live.app !== "leaderbot-fb-image-gen" ||
    live.identity !== contract.baseDeployment ||
    live.expectedImage !== contract.baseImage ||
    live.releaseVersion !== contract.baseReleaseVersion
  ) {
    throw Error(
      "The active Fly release differs from the ordinary handoff predecessor",
    );
  }
}
function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
}
function materialize(target) {
  if (existsSync(target)) throw Error("Choose a new candidate directory");
  if (
    git(root, "rev-parse", materials.baseCommit + ":apps/image-gen") !==
    materials.baseTree
  )
    throw Error("The predecessor source tree differs");
  git(root, "clone", "--no-checkout", "--no-hardlinks", "--", root, target);
  git(target, "checkout", "--detach", materials.baseCommit);
  git(target, "apply", "--index", path.join(recipe, "webhook-hooks.patch"));
  git(
    target,
    "apply",
    "--index",
    path.join(root, "deploy/production/owner-photo-pilot/dependencies.patch"),
  );
  const appPath = "apps/image-gen/";
  const copies = [
    "server/_core/meta/v2MessengerHandoff.ts",
    "server/_core/meta/v2MessengerHandoff.test.ts",
    "server/generationGuard.atomic.test.ts",
  ].map((p) => appPath + p);
  for (const file of copies)
    copyFileSync(path.join(root, file), path.join(target, file));
  const legacyType = appPath + "server/_core/meta/webhookIngressPrivacy.d.ts";
  copyFileSync(
    path.join(recipe, "webhookIngressPrivacy.d.ts.fixture"),
    path.join(target, legacyType),
  );
  git(target, "add", "--", ...copies, legacyType);
  const expected = [
    ...copies,
    legacyType,
    ...[
      "server/_core/meta/webhookIngressQueue.ts",
      "server/_core/webhookReplayProtection.ts",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
    ].map((p) => appPath + p),
  ].sort();
  const actual = git(
    target,
    "diff",
    "--cached",
    "--name-only",
    materials.baseCommit,
  )
    .split("\n")
    .sort();
  if (!isDeepStrictEqual(actual, expected))
    throw Error("Files outside the reviewed adapter scope");
  git(target, "diff", "--cached", "--check");
  const tree = git(target, "write-tree");
  if (
    git(target, "rev-parse", tree + ":apps/image-gen") !==
    materials.candidateTree
  )
    throw Error("The assembled adapter tree differs from the reviewed tree");
  console.log(
    "Prepared the reviewed ordinary Messenger handoff tree " +
      materials.candidateTree,
  );
}
if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  const [action, value, ...extra] = process.argv.slice(2);
  if (action === "check-promoted-live" && value && extra.length === 1) {
    const policy = app.reviewedOrdinaryMessengerMaterials?.[extra[0]];
    if (policy) {
      assertReviewedBase(policy, app);
      assertLiveBase(policy, JSON.parse(readFileSync(value, "utf8")));
    }
  } else if (extra.length || !action || !value)
    throw Error("Use prepare NEW_DIRECTORY or check-live SETTLED_JSON");
  else if (action === "prepare") {
    assertReviewedBase(materials, app);
    materialize(path.resolve(value));
  } else if (action === "check-live") {
    assertReviewedBase(materials, app);
    assertLiveBase(materials, JSON.parse(readFileSync(value, "utf8")));
  } else throw Error("Unknown handoff preparation command");
}
