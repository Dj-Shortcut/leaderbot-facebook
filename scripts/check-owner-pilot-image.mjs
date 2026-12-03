import { execFileSync } from "node:child_process";
import { reviewedAttestationPolicy } from "./verify-production-artifact-attestation.mjs";

const [image, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error("Provide the reviewed image digest.");
const policy = reviewedAttestationPolicy("image-gen", image);
const labels = JSON.parse(execFileSync("docker", [
  "image", "inspect", "--format", "{{json .Config.Labels}}", image,
], { encoding: "utf8", timeout: 15000 }));
for (const [label, expected] of [
  ["io.leaderbot.owner-photo-pilot", policy.pilotMaterials],
  ["io.leaderbot.v394-page-audit", policy.pageMaterials],
]) {
  if ((labels?.[label] ?? "") !== (expected ? "v1" : ""))
    throw new Error("Runtime image marker differs from reviewed materials.");
}
