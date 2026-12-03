import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  assertLiveBase,
  assertReviewedBase,
  materials,
} from "./prepare-ordinary-messenger-handoff.mjs";
const app = JSON.parse(
  readFileSync(
    new URL("../deploy/production/apps.json", import.meta.url),
    "utf8",
  ),
).apps["image-gen"];
describe("isolated ordinary Messenger adapter predecessor", () => {
  const settled = {
    target: "image-gen",
    app: "leaderbot-fb-image-gen",
    releaseVersion: 394,
    expectedImage: materials.baseImage,
    identity: materials.baseDeployment,
  };
  it("accepts just the reviewed active app, release, revision and immutable image", () => {
    expect(() => assertReviewedBase(materials, app)).not.toThrow();
    expect(() => assertLiveBase(materials, settled)).not.toThrow();
    for (const delta of [
      { releaseVersion: 395 },
      { identity: "deploy-123-1" },
      { expectedImage: app.reviewedImage },
      { app: "different" },
      { target: "gateway" },
    ]) {
      expect(() =>
        assertLiveBase(materials, { ...settled, ...delta }),
      ).toThrow();
    }
    for (const delta of [
      { baseCommit: "0".repeat(40) },
      { baseImage: app.reviewedImage },
      { baseDeployment: "deploy-123-1" },
    ]) {
      expect(() =>
        assertReviewedBase({ ...materials, ...delta }, app),
      ).toThrow();
    }
  });
});
