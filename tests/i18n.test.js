import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bookingMessages } from "../src/booking-messages.js";

test("keyed booking messages cover the same keys in English and Indonesian", () => {
  const { en, id } = bookingMessages;
  assert.deepEqual(Object.keys(id).sort(), Object.keys(en).sort());
  for (const [locale, messages] of Object.entries(bookingMessages)) {
    for (const [key, value] of Object.entries(messages)) {
      assert.ok(typeof value === "string" && value.trim(), `${locale}.${key}`);
    }
  }
});

test("customer translation copy contains no em dashes", () => {
  for (const [locale, messages] of Object.entries(bookingMessages)) {
    for (const [key, value] of Object.entries(messages)) {
      assert.doesNotMatch(value, /\u2014/, `${locale}.${key}`);
    }
  }
  // The legacy dictionary uses the English text as the Indonesian lookup key.
  const literalCopy = readFileSync(new URL("../src/i18n.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(literalCopy, /\u2014|\\u(?:2014|\{0*2014\})/i);
});
