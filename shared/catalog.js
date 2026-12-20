// Transcribed from Rien's price guides. Amounts are IDR.
// Makeup is estimated at two hours. Retouch variants conservatively reserve
// that application plus the maximum three-hour retouch window in the pricelist.
export const engagementCategory = "Engagement / Mom of Bride / Sister of Bride";

const packages = [
  [
    "The Bride",
    [1600000, 2200000],
    "Wedding day makeup for the bride.",
  ],
  [
    engagementCategory,
    [700000, 1050000, 1000000, 1650000],
    "For engagement, the mother of the bride or the sister of the bride.",
  ],
  [
    "The Graduate",
    [600000, 900000, 900000, 1500000],
    "For the graduating client.",
  ],
  [
    "The Companion",
    [500000, 800000, 750000, 1300000],
    "For a companion attending graduation.",
  ],
  [
    "The Guest",
    [500000, 800000, 750000, 1300000],
    "For bridesmaids, wedding guests, prom, parties, event guests, MCs and concerts.",
  ],
  [
    "The Moments",
    [600000, 900000, 900000, 1500000],
    "For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding, the mother or sister of the bride-to-be, and photoshoots.",
  ],
];
const variants = [
  "Makeup Only",
  "Makeup Only with Retouch (max 3 hours)",
  "Makeup + Hairdo / Hijabdo",
  "Makeup + Hairdo / Hijabdo with Retouch (max 3 hours)",
];
const brideVariants = [variants[0], "With Retouch (max 3 hours)"];
const engagementVariants = [
  ...variants.slice(0, 2),
  "Makeup with Hairdo/Hijabdo",
  "Makeup with Hairdo/Hijabdo with Retouch (max 3 hours)",
];
export const standbyFees = { bridal: 150000, standard: 100000 };
export const packageExclusions = {
  bridal: "Accessories, bridal attire, melati and soft lenses are not included.",
  standard: "Accessories, attire, melati and soft lenses are not included.",
};
export const bridalAddOns = [
  { name: "Hairdo with stylist", price: 350000, startsFrom: true },
  { name: "Hijabdo with stylist", price: 350000, startsFrom: true },
  { name: "Trial Wedding Makeup", price: 650000 },
];
export const guidePrice = (price) => `Rp ${price.toLocaleString("id-ID")}`;

export const rienCatalog = packages.flatMap(([category, prices, description]) =>
  prices.map((price, index) => {
    const bridal = category === "The Bride";
    const labels = bridal ? brideVariants : category === engagementCategory ? engagementVariants : variants;
    return {
      name: `${category} — ${labels[index]}`,
      category,
      price,
      duration: index % 2 ? 300 : 120,
      description: [
        description,
        "Makeup takes about two hours per person.",
        index % 2 && "Retouch is available for up to three hours after the initial makeup application is complete.",
        bridal && "Hairdo and hijabdo are available separately with a professional stylist.",
        index >= 2 && "Hairdo or hijabdo is included and provided by a professional stylist.",
        packageExclusions[bridal ? "bridal" : "standard"],
        !bridal && "Prices are non-negotiable.",
        `Overtime or standby costs ${guidePrice(bridal ? standbyFees.bridal : standbyFees.standard)} per hour.`,
        "Rien quotes transport separately based on location.",
      ].filter(Boolean).join(" "),
    };
  }),
);
const previousBookingPolicy =
  "DP 50% untuk mengamankan tanggal setelah konfirmasi studio. Pelunasan maksimal H-7; pemesanan kurang dari H-7 wajib lunas. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist.";

export const bookingConfirmation = {
  en: "Rien confirms the slot once she receives the 50% deposit. Appointments seven days away or sooner require full payment.",
  id: "Jadwal dikonfirmasi setelah DP 50% diterima. Mulai H-7, pembayaran wajib lunas.",
};

export const bookingPolicy =
  `${bookingConfirmation.id} Pelunasan maksimal H-7. Biaya transport belum termasuk. Cek ketentuan pembatalan & persiapan di pricelist.`;

export const currentBookingNote = (note) =>
  note === previousBookingPolicy ||
  note === "Jadwal dikonfirmasi setelah DP 50% diterima (atau lunas jika booking < H-7). Pelunasan maksimal H-7. Biaya transport belum termasuk. Cek ketentuan pembatalan & persiapan di pricelist." ||
  note === "Rien mengonfirmasi jadwal setelah menerima DP 50%. Pemesanan kurang dari tujuh hari sebelum acara wajib lunas. Pelunasan maksimal H-7. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist."
    ? bookingPolicy : note;
