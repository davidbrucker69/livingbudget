import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Secrets at rest (bank access tokens) are sealed with AES-256-GCM under a key derived from
// LB_SEAL_KEY for one purpose, so a sealed value cannot be opened for another purpose. The
// key is 32 or more random bytes, given as hex or base64. With no key nothing is sealed or
// opened: bank linking stays off.

const VERSION = "v1";

function rootKey(raw: string | undefined): Buffer | null {
  if (!raw) return null;
  const v = raw.trim();
  const bytes = /^[0-9a-f]+$/i.test(v) && v.length % 2 === 0 ? Buffer.from(v, "hex") : Buffer.from(v, "base64");
  return bytes.length >= 32 ? bytes : null;
}

export function sealKeyReady(raw = process.env.LB_SEAL_KEY): boolean {
  return rootKey(raw) !== null;
}

function keyFor(purpose: string, raw: string | undefined): Buffer {
  const root = rootKey(raw);
  if (!root) throw new Error("LB_SEAL_KEY is not set to 32 or more random bytes.");
  return Buffer.from(hkdfSync("sha256", root, Buffer.alloc(0), `livingbudget:${purpose}`, 32));
}

export function seal(plain: string, purpose: string, raw = process.env.LB_SEAL_KEY): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFor(purpose, raw), iv);
  c.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [VERSION, iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function unseal(sealed: string, purpose: string, raw = process.env.LB_SEAL_KEY): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== VERSION || !iv || !tag || body === undefined) throw new Error("Not a sealed value.");
  const d = createDecipheriv("aes-256-gcm", keyFor(purpose, raw), Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(purpose));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}
