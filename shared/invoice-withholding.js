export const pph21Label = "PPh 21 (2.5%)";

export function pph21Line(value, mode) {
  const gross = mode === "net" ? Math.round(value * 40 / 39) : value;
  const withheld = Math.round(gross / 40);
  return { gross, withheld, net: gross - withheld };
}
