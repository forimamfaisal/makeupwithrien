import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";

const directory =
  process.env.DATA_DIR ||
  resolve(import.meta.dirname, "../../..", "atelier-data");
mkdirSync(directory, { recursive: true });
const hashFile = join(directory, "owner-setup.hash");
if (existsSync(hashFile))
  throw new Error("A setup-key hash already exists. Refusing to replace it.");
const key = randomBytes(24).toString("base64url");
writeFileSync(join(directory, "owner-setup.key"), key, {
  mode: 0o600,
  flag: "wx",
});
writeFileSync(hashFile, createHash("sha256").update(key).digest("hex"), {
  mode: 0o600,
  flag: "wx",
});
console.log(
  "One-time owner setup key saved in DATA_DIR/owner-setup.key (private). Read it locally, store it securely, and remove the plaintext file after setup. The key is invalid once the owner password is set.",
);
