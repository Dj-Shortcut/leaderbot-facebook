import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const recipe = path.join(root, "deploy/production/owner-photo-pilot");
const policy = JSON.parse(readFileSync(path.join(recipe,"source.json"), "utf8"));
const current = JSON.parse(readFileSync(path.join(root,"deploy/production/apps.json"), "utf8")).apps["image-gen"];
const target = process.argv[2] && path.resolve(process.argv[2]);
const rehearsePublished = process.argv[3] === "--rehearse-published" && process.argv.length === 4;
if (!target || (process.argv.length !== 3 && !rehearsePublished) || existsSync(target))
  throw new Error("Provide one new, empty destination path that does not exist.");
const reviewedBase = current.reviewedSourceCommit === policy.baseCommit && current.reviewedImage === policy.baseImage;
const exactPublishedPilot = rehearsePublished &&
  current.reviewedRollbackImages?.includes(policy.baseImage) &&
  current.reviewedRollbackSourceCommits[policy.baseImage] === policy.baseCommit &&
  Object.entries(current.reviewedOwnerPhotoPilotMaterials ?? {}).some(([digest, recorded]) =>
    (digest === current.reviewedImage || current.reviewedRollbackImages.includes(digest)) &&
    isDeepStrictEqual(recorded, policy));
if (!reviewedBase && !exactPublishedPilot)
  throw new Error("The project no longer reviews this exact production predecessor.");

function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding:"utf8" }).trim();
}
if (git(root,"rev-parse",policy.baseCommit + ":apps/image-gen") !== policy.baseTree)
  throw new Error("The base source does not match the reviewed application tree.");
git(root, "clone", "--no-checkout", "--no-hardlinks", "--", root, target);
git(target, "checkout", "--detach", policy.baseCommit);
git(target, "apply", "--index", path.join(recipe, "webhook-hooks.patch"));
const dependencies = ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]
  .map(file => "apps/image-gen/" + file);
git(target, "apply", "--index", path.join(recipe, "dependencies.patch"));
const files = [
  ["stagingTestRelay.ts","apps/image-gen/server/_core/meta/stagingTestRelay.ts"],
  ["stagingTestRelay.test.ts.fixture","apps/image-gen/server/stagingTestRelay.test.ts"],
];
for (const [source, dest] of files) copyFileSync(path.join(recipe, source), path.join(target,dest));
const clockTest = "apps/image-gen/server/generationGuard.atomic.test.ts";
copyFileSync(path.join(root,clockTest),path.join(target,clockTest));
git(target, "add", "--", ...files.map(([,dest]) => dest), clockTest);
const expectedFiles = [...files.map(([,dest]) => dest), clockTest, ...dependencies,
  "apps/image-gen/server/_core/meta/webhookIngressQueue.ts",
  "apps/image-gen/server/_core/webhookReplayProtection.ts"].sort();
const actualFiles = git(target,"diff","--cached","--name-only",policy.baseCommit).split("\n").sort();
if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) throw new Error("Unexpected candidate paths.");
git(target,"diff","--cached","--check");
const tree = git(target,"write-tree");
const candidateTree = git(target,"rev-parse",tree + ":apps/image-gen");
if (candidateTree !== policy.candidateTree)
  throw new Error("Unreviewed candidate application tree: " + candidateTree);
console.log("Prepared owner photo pilot source " + candidateTree + " from " + policy.baseCommit + ".");
