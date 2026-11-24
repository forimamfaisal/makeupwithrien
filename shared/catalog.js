// Transcribed from Rien's four supplied, designed pricelists. Amounts are IDR.
// Makeup is estimated at two hours. Retouch variants conservatively reserve
// that application plus the maximum three-hour retouch window in the pricelist.
const packages = [
  [
    "The Bride",
    [1600000, 2200000],
    "Bridal makeup. Accessories, attire, melati and soft lenses are not included.",
  ],
  [
    "Engagement & Family",
    [700000, 1050000, 1000000, 1650000],
    "For engagement, mother of the bride and sister of the bride.",
  ],
  [
    "The Graduate",
    [600000, 900000, 900000, 1500000],
    "The Graduate package from the graduation pricelist.",
  ],
  [
    "The Companion",
    [500000, 800000, 750000, 1300000],
    "The Companion package from the graduation pricelist.",
  ],
  [
    "The Guest",
    [500000, 800000, 750000, 1300000],
    "For bridesmaids, wedding guests, prom, parties, events, MC and concerts.",
  ],
  [
    "The Moments",
    [600000, 900000, 900000, 1500000],
    "For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots.",
  ],
];
const variants = [
  "Makeup only",
  "Makeup only + retouch",
  "Makeup + hairdo/hijabdo",
  "Makeup + hairdo/hijabdo + retouch",
];
export const rienCatalog = packages.flatMap(([category, prices, description]) =>
  prices.map((price, index) => ({
    name: `${category} — ${variants[index]}`,
    category,
    price,
    duration: index % 2 ? 300 : 120,
    description: `${description} ${index % 2 ? "Retouch up to three hours after makeup application." : "Approx. two hours per person."} Transport is quoted separately.`,
  })),
);
const previousBookingPolicy =
  "DP 50% untuk mengamankan tanggal setelah konfirmasi studio. Pelunasan maksimal H-7; pemesanan kurang dari H-7 wajib lunas. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist.";

export const bookingConfirmation = {
  en: "Rien confirms the slot once she receives the 50% deposit. Bookings less than seven days ahead require full payment.",
  id: "Rien mengonfirmasi jadwal setelah menerima DP 50%. Pemesanan kurang dari tujuh hari sebelum acara wajib lunas.",
};

export const bookingPolicy =
  `${bookingConfirmation.id} Pelunasan maksimal H-7. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist.`;

export const currentBookingNote = (note) =>
  note === previousBookingPolicy ? bookingPolicy : note;
