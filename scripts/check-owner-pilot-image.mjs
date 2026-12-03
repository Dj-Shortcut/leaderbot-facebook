import { execFileSync } from "node:child_process";
import { reviewedAttestationPolicy } from "./verify-production-artifact-attestation.mjs";

const [image, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error("Provide the reviewed image digest.");
const policy = reviewedAttestationPolicy("image-gen", image);
const label = execFileSync("docker", [
  "image", "inspect", "--format",
  '{{if index .Config.Labels "io.leaderbot.owner-photo-pilot"}}{{index .Config.Labels "io.leaderbot.owner-photo-pilot"}}{{end}}',
  image,
], { encoding: "utf8", timeout: 15000 }).trim();
if (label !== (policy.pilotMaterials ? "v1" : "")) throw new Error("Pilot image marker differs from reviewed materials.");

const handoffLabel = execFileSync("docker", [
  "image", "inspect", "--format",
  '{{if index .Config.Labels "io.leaderbot.ordinary-messenger-handoff"}}{{index .Config.Labels "io.leaderbot.ordinary-messenger-handoff"}}{{end}}',
  image,
], { encoding: "utf8", timeout: 15000 }).trim();
if (handoffLabel !== (policy.ordinaryMaterials ? "v1" : "")) throw new Error("Ordinary handoff image marker differs from reviewed materials.");
