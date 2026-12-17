import { test } from "node:test";
import assert from "node:assert/strict";
import { cn } from "../src/lib/utils.ts";

test("cn keeps the last conflicting class within each breakpoint", () => {
  assert.equal(cn("p-2", "p-4"), "p-4");
  assert.equal(cn("p-4", "p-2"), "p-2");
  assert.equal(cn("p-2 md:p-4", "md:p-6"), "p-2 md:p-6");
});

test("cn combines conditional classes before resolving conflicts", () => {
  assert.equal(cn("panel p-2", ["flex", { "p-4": true, hidden: false }]), "panel flex p-4");
});
