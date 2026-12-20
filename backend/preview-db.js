import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const dataDir = process.env.DATA_DIR || resolve(import.meta.dirname, "../../..", "atelier-data");
mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(join(dataDir, "studio.sqlite"));
db.exec("PRAGMA foreign_keys=ON");
