// A router may select one entry from a Meta-signed delivery without reconstructing the signed body.
// This check supplements the normal Meta signature verification on each backend.
const enc = new globalThis.TextEncoder();
const asKey = secret =>
  globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
const msg = (providerSig, selector, time, owner) =>
  enc.encode(
    ["leaderbot-cutover-selection-v1", owner, time, selector, providerSig].join(
      "\n"
    )
  );
export async function selectionHeaders(
  secret,
  providerSig,
  selector,
  time,
  owner
) {
  if (typeof secret !== "string" || secret.length < 32)
    throw Error("missing-router-key");
  const bytes = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      "HMAC",
      await asKey(secret),
      msg(providerSig, selector, time, owner)
    )
  );
  return {
    "x-leaderbot-select": selector,
    "x-leaderbot-select-time": time,
    "x-leaderbot-select-mac": Array.from(bytes, b =>
      b.toString(16).padStart(2, "0")
    ).join(""),
  };
}
export function routerRequired(raw) {
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw Error("invalid-router-required-config");
}
export async function selectedIngress(
  payload,
  headers,
  { secret, owner, page, required },
  now = Date.now()
) {
  const selector = headers.get("x-leaderbot-select");
  if (
    (required || selector !== null) &&
    (!/^\d{1,32}$/.test(page || "") ||
      typeof secret !== "string" ||
      secret.length < 32)
  )
    throw Error("invalid-router-config");
  if (
    selector !== null &&
    (!Array.isArray(payload.entry) ||
      !payload.entry.length ||
      payload.entry.some(e => e?.id !== page))
  )
    throw Error("wrong-page-batch");
  if (selector === null) {
    if (required && payload.entry?.some(entry => entry?.id === page))
      throw Error("missing-selection");
    return payload;
  }
  const time = headers.get("x-leaderbot-select-time") || "",
    signature = headers.get("x-leaderbot-select-mac") || "",
    providerSig = headers.get("x-hub-signature-256") || "";
  if (
    !["fly", "cloudflare"].includes(owner) ||
    typeof secret !== "string" ||
    secret.length < 32 ||
    !/^\d{1,6}:\d{1,6}$/.test(selector) ||
    !/^\d{13}$/.test(time) ||
    Math.abs(now - Number(time)) > 60000 ||
    !/^sha256=[a-f0-9]{64}$/.test(providerSig) ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    throw Error("invalid-selection");
  const ok = await globalThis.crypto.subtle.verify(
    "HMAC",
    await asKey(secret),
    Uint8Array.from(signature.match(/../g), v => parseInt(v, 16)),
    msg(providerSig, selector, time, owner)
  );
  if (!ok) throw Error("invalid-selection");
  const [e, i] = selector.split(":").map(Number),
    entry = payload.entry?.[e],
    item = entry?.messaging?.[i];
  if (payload.object !== "page" || entry?.id !== page || !item)
    throw Error("invalid-selected-event");
  return {
    object: "page",
    entry: [
      {
        id: entry.id,
        ...(entry.time === undefined ? {} : { time: entry.time }),
        messaging: [item],
      },
    ],
  };
}
