export const pph21Label = "PPh 21 (2.5%)";

export function pph21Line(value, mode) {
  const gross = mode === "net" ? Math.round(value * 40 / 39) : value;
  const withheld = Math.round(gross / 40);
  return { gross, withheld, net: gross - withheld };
}

export function collaborationAmounts(subtotal, ppn = 0, deduction = 0) {
  return { subtotal, ppn, deduction, payable: subtotal + ppn - deduction };
}

export function maskedNpwp(value) {
  return value && `**** **** **** ${value.slice(-4)}`;
}

export function billingReferences({ taxRefs, contract, contractDate, handover, period }) {
  return [
    ["Contract / SPK",contract,contractDate],
    ["Service period",period],
    ["BAST",handover],
    ["Faktur Pajak", taxRefs?.faktur, taxRefs?.fakturDate],
    ["Bukti Potong", taxRefs?.buktiPotong, taxRefs?.buktiPotongDate],
  ].filter(([, number]) => number);
}

export function rupiahWords(amount) {
  const units = ["nol","satu","dua","tiga","empat","lima","enam","tujuh","delapan","sembilan","sepuluh","sebelas"];
  function spell(n) {
    if (n < 12) return units[n];
    if (n < 20) return `${units[n-10]} belas`;
    for (const [scale,label] of [[1e9,"miliar"],[1e6,"juta"],[1000,"ribu"],[100,"ratus"],[10,"puluh"]]) {
      if (n < scale) continue;
      const count = Math.floor(n/scale);
      const prefix = count === 1 && (scale === 100 || scale === 1000) ? `se${label}` : `${spell(count)} ${label}`;
      return n % scale ? `${prefix} ${spell(n%scale)}` : prefix;
    }
  }
  const words = spell(amount);
  return `${words[0].toUpperCase()}${words.slice(1)} rupiah`;
}

export function feeSubtotal(collaboration) {
  return collaboration.items.reduce((sum, item) => sum + item.amount, 0);
}
