import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertReviewedRestoreConfigCopy, validateDeploymentEnabled,
  validateReviewedRollbackImage, verifyPageAuditRolloutWindow,
} from "./validate-production-deployment.mjs";

export function deployReviewedImageGen(args, {
  rootDir = process.cwd(), image = process.env.FLY_IMAGE_GEN_REVIEWED_IMAGE,
  now = Date.now, run = spawnSync, onWindowRejected = () => {},
} = {}) {
  validateDeploymentEnabled("image-gen", rootDir);
  validateReviewedRollbackImage("image-gen", image, rootDir);
  let restoreConfig, identity;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--remote-only" || flag === "--yes") continue;
    const value = args[++i];
    if (flag === "--config" && !restoreConfig && path.isAbsolute(value ?? "")) restoreConfig = value;
    else if (flag === "--env" && !identity && /^LEADERBOT_DEPLOYMENT_IDENTITY=(none|deploy-[0-9]+-[0-9]+)$/.test(value ?? "")) {
      identity = value.split("=")[1];
    } else if (flag !== "--image-label" || !/^[a-zA-Z0-9._-]+$/.test(value ?? "")) {
      throw Error("Unexpected image-gen rollout argument");
    }
  }
  if (restoreConfig) assertReviewedRestoreConfigCopy("image-gen", image, identity, restoreConfig, rootDir,
    "The captured restore configuration must match the reviewed release");
  const command = ["deploy", "--config", "fly.toml", "--strategy", "rolling", "--image", image, ...args];
  const options = { cwd: path.join(rootDir, "apps/image-gen"), stdio: "inherit" };
  try {
    verifyPageAuditRolloutWindow(image, { rootDir, configPath: restoreConfig, now: now() });
  } catch (error) {
    onWindowRejected();
    throw error;
  }
  const result = run("fly", command, options);
  if (result.error) throw result.error;
  if (!Number.isInteger(result.status)) throw Error("Fly process did not exit normally");
  return result.status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const [flag, image, ...args] = process.argv.slice(2);
    if (flag !== "--image" || !image || image !== process.env.FLY_IMAGE_GEN_REVIEWED_IMAGE) {
      throw Error("Expected the reviewed image");
    }
    process.exitCode = deployReviewedImageGen(args, {
      image, onWindowRejected() {
        if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "window_rejected=true\n");
      },
    });
  } catch {
    process.stderr.write("Reviewed image-gen deployment could not proceed.\n");
    process.exitCode = 1;
  }
}
