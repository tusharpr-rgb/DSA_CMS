import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function encryptionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be configured.");
  return createHash("sha256").update(secret).digest();
}
function base32Encode(input: Buffer) {
  let bits = 0, value = 0, output = "";
  for (const byte of input) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}
function base32Decode(input: string) {
  let bits = 0, value = 0; const output: number[] = [];
  for (const char of input.toUpperCase().replace(/=+$/, "")) { const index = alphabet.indexOf(char); if (index < 0) throw new Error("Invalid authenticator secret."); value = (value << 5) | index; bits += 5; if (bits >= 8) { output.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(output);
}
export function createTotpSecret() { return base32Encode(randomBytes(20)); }
export function encryptTotpSecret(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv); const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}
export function decryptTotpSecret(value: string) {
  const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv); decipher.setAuthTag(tag); return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step)); const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest(); const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}
export function matchTotpStep(secret: string, candidate: string, lastUsedStep = 0, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(candidate)) return null;
  const current = Math.floor(now / 30_000);
  for (const step of [current - 1, current, current + 1]) {
    if (step <= lastUsedStep) continue;
    const expected = Buffer.from(codeAt(secret, step)); const actual = Buffer.from(candidate);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return step;
  }
  return null;
}
export function authenticatorUri(secret: string, email: string, departmentCode: string) {
  const label = encodeURIComponent(`Mahavir Shree:${email} (${departmentCode})`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Mahavir%20Shree%20International&algorithm=SHA1&digits=6&period=30`;
}
