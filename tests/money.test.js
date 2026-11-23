import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWholeMoney } from "../src/money.js";

test("whole-rupiah entry preserves Indonesian grouping and zero decimals", () => {
  for (const value of ["150000", "150.000", "Rp 150.000,00", "IDR 150.000,0"])
    assert.equal(parseWholeMoney(value), "150000");
  assert.equal(parseWholeMoney("125.000"), "125000");
  assert.equal(parseWholeMoney("0200000"), "200000");
  for (const value of [
    "150.000,50",
    "150,000",
    "1e6",
    "-150000",
    "150.00",
    "15.00.000",
  ])
    assert.equal(parseWholeMoney(value), null);
  assert.equal(parseWholeMoney("$150,000.00", "USD"), "150000");
  assert.equal(parseWholeMoney("£150", "GBP"), "150");
  assert.equal(parseWholeMoney("A$150", "AUD"), "150");
  assert.equal(parseWholeMoney("USD 150", "IDR"), null);
  assert.equal(parseWholeMoney("Rp 150", "USD"), null);
  assert.equal(parseWholeMoney(""), "");
});
