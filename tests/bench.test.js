import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("local latency benchmark exercises the registered API and records SQL and expiry", () => {
  const script = fileURLToPath(new URL("../scripts/bench.js", import.meta.url));
  const output = execFileSync(process.execPath, [script, "--samples", "1", "--warmup", "0", "--json"], {
    timeout: 15000,
  });
  const report = JSON.parse(output);
  const studio = report.endpoints.find(({ name }) => name === "GET /studio");
  assert.ok(studio?.bytes > 0);
  assert.ok(studio.calls > 0);
  assert.equal(report.expiration.count, 1);
  const expire = report.sql.find(({ sql }) => sql.includes("Automatically cancelled"));
  assert.ok(expire?.plan.some((detail) => detail.includes("bookings_pending_created")));
});
