import { test } from "node:test";
import assert from "node:assert/strict";
import { getStored, setStored } from "../src/storage.js";

test("blocked browser storage uses defaults and does not crash app boot", () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("Storage denied");
    },
  });
  try {
    assert.equal(getStored("localStorage", "rien-language", "id"), "id");
    assert.equal(setStored("localStorage", "rien-language", "en"), false);
  } finally {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});
