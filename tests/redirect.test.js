import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../redirect/worker.js";

test("the legacy address permanently redirects to the new address", async () => {
  for (const path of ["/", "/studio", "/invoice/test%2Ftoken?lang=id&tag=a%2Bb&tag=c"]) {
    const response = await worker.fetch(new Request(`https://makeup-with-rien.forimamfaisal.workers.dev${path}`));
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), `https://byriendiaa.forimamfaisal.workers.dev${path}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("a hostname-like path cannot change the redirect destination", async () => {
  const response = await worker.fetch(new Request("http://localhost:8787//example.com/path?"));
  assert.equal(response.headers.get("location"), "https://byriendiaa.forimamfaisal.workers.dev//example.com/path?");
});

test("the reverse redirect preserves links shared before rollback", async () => {
  const host = "makeup-with-rien.forimamfaisal.workers.dev";
  for (const path of ["/invoice/example?lang=id", "/api/calendar/example.ics"]) {
    const response = await worker.fetch(new Request(`https://byriendiaa.forimamfaisal.workers.dev${path}`), {
      REDIRECT_HOST: host,
    });
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), `https://${host}${path}`);
  }
});
