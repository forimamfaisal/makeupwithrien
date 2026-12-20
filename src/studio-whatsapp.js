import { bookingConfirmation } from "../shared/catalog.js";

const sections = (...blocks) => blocks.flatMap((block) => {
  const lines = (Array.isArray(block) ? block : [block])
    .flatMap((line) => line?.split(/\r\n?|\n/) ?? [])
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length ? [lines.join("\n")] : [];
}).join("\n\n");
const field = (label, value) => value?.trim() ? `*${label}:* ${value.trim()}` : "";

export const paymentReminderText = (amount, bank, isDeposit = false) => sections(
  `Halo kak🤍 aku izin reminder untuk melakukan ${isDeposit ? "pembayaran DP" : "pelunasan"} invoice kakak ya🥰`,
  field(isDeposit ? "DP" : "Sisa tagihan", amount),
  bank?.trim() ? ["*Transfer ke:*", bank] : "",
  "Terima kasih dear🤍",
);

export const paymentThanksText = sections(
  "Halo kak, terima kasih ya kak sudah aku terima🤍",
  "Untuk persiapan di hari H bisa cek di T&C dan Before & The Day pada katalog profile wa aku ya kak, agar makeup berjalan lancar.",
  "Terima kasih😊",
);

export function appointmentReminderText({ name, service, schedule, address, mapsUrl, ref, tomorrow }) {
  const isAddressLink = /^https?:\/\/\S+$/i.test(address?.trim() || "");
  const link = mapsUrl?.trim() || (isAddressLink ? address.trim() : "");
  return sections(
    `Halo kak ${name}🤍 aku izin mengingatkan jadwal makeup${tomorrow ? " besok" : ""} ya🥰`,
    [
      field("Paket", service),
      field("Jadwal", schedule),
      field("Lokasi", !isAddressLink && address?.trim() || (!link ? "Mohon konfirmasi alamatnya ya kak." : "")),
      link ? ["*Maps:*", link].join("\n") : "",
    ],
    [
      "*Persiapan di hari H:*",
      "• Wajah bersih dan sudah dicuci",
      "• Rambut kering (tidak basah/lembap)",
      "• Hijab dan ciput sudah disetrika",
      "• Pakai atasan berkancing atau longgar",
    ],
    [field("Ref", ref), `Sampai ketemu${tomorrow ? " besok" : ""} ya kak🤍`],
  );
}

const bookingStatuses = {
  id: {
    confirmed: "Jadwal kakak sudah terkonfirmasi ya🥰",
    pending: `Pengajuan kakak sedang aku cek dulu ya. ${bookingConfirmation.id}🤍`,
    completed: "Terima kasih banyak sudah makeup bareng aku ya kak🤍",
    cancelled: "Jadwal ini sudah dibatalkan ya kak.",
    other: "Kalau ada yang mau ditanyakan kabari aku ya kak🤍",
  },
  en: {
    confirmed: "Your appointment is confirmed.",
    pending: `Your request is awaiting studio confirmation. ${bookingConfirmation.en}`,
    completed: "Your appointment is marked completed. Thank you.",
    cancelled: "This appointment is cancelled.",
    other: "Please contact the studio about your appointment.",
  },
};

export function bookingFollowUpText({ client, service, schedule, ref, status }, locale) {
  const id = locale === "id";
  const statuses = bookingStatuses[locale];
  return sections(
    id ? `Halo kak ${client}🤍` : `Hi ${client},`,
    [field(id ? "Paket" : "Service", service), field(id ? "Jadwal" : "Appointment", schedule), field("Ref", ref)],
    statuses[status] || statuses.other,
  );
}

export function invoiceDraftText({ client, studio, ref, items, schedule, total, paid, balance, due, bank, status, url, brand, reminder, now, deposit, full, settled, reviewing }, locale, cancellationNotice) {
  const id = locale === "id";
  const cancelled = status === "cancelled";
  if (!cancelled && (settled || reviewing)) return sections(
    brand ? (id ? `Yth. ${client},` : `Dear ${client},`) : (id ? `Halo Kak ${client},` : `Hi ${client},`),
    reviewing ? (id ? "Bukti transfer sedang diperiksa. Tidak perlu transfer lagi." : "Your transfer is under review. Please don't pay again.") :
      (id ? `Pembayaran untuk ${ref} sudah lunas.` : `Invoice ${ref} is paid in full.`),
    status === "confirmed" ? (id ? "Jadwal sudah dikonfirmasi." : "Your appointment is confirmed.") :
      status === "pending" ? (id ? "Jadwal menunggu konfirmasi." : "Appointment awaiting confirmation.") : "",
    schedule, url,
  );
  if (brand) return sections(
    id ? `Yth. ${client},` : `Dear ${client},`,
    reminder
      ? id ? `Kami ingin mengingatkan pembayaran invoice ${ref} untuk kolaborasi dengan ${brand}.` : `A reminder about invoice ${ref} for the collaboration with ${brand}.`
      : id ? `Berikut invoice ${ref} dari ${studio} untuk kolaborasi dengan ${brand}.` : `Here is invoice ${ref} from ${studio} for the collaboration with ${brand}.`,
    [field("Total", total), field(id ? "Sisa tagihan" : "Balance due", balance), field(id ? "Jatuh tempo" : "Due", due)],
    [id ? "Rincian dan PDF:" : "Invoice details and PDF:", url],
    id ? "Terima kasih." : "Thank you.",
  );
  return sections(
    id
      ? cancelled
        ? `Halo kak ${client}🤍 berikut catatan invoice dari ${studio} untuk jadwal yang sudah dibatalkan ya kak:`
        : `Halo kak ${client}🤍 berikut invoice dari ${studio} ya🥰`
      : `Hi ${client}, here is your invoice from ${studio}.`,
    [
      field("Ref", ref),
      items,
      field(id ? "Jadwal" : "Appointment", schedule),
    ],
    [
      field("Total", total),
      field(id ? "Sudah dibayar" : "Paid", paid),
      !cancelled && now ? field(deposit ? (id ? "DP sekarang" : "Deposit due now") : (id ? "Bayar sekarang" : "Pay now"), now) : "",
      !cancelled ? field(id ? "Sisa tagihan" : "Balance due", balance) : "",
      !cancelled ? field(id ? "Jatuh tempo" : "Due", due) : "",
    ],
    !cancelled && bank?.trim() ? [id ? "*Transfer ke:*" : "*Bank details:*", bank] : "",
    status === "pending" ? full
      ? (id ? "Rien akan mengecek jadwal setelah pembayaran penuh diverifikasi." : "Rien will check availability after verifying full payment.")
      : bookingConfirmation[locale] : "",
    cancelled
      ? id ? "Booking ini sudah dibatalkan/kedaluwarsa, jadi tidak perlu melakukan pembayaran untuk invoice ini ya kak." : cancellationNotice
      : "",
    [id ? cancelled ? "Lihat rincian PDF:" : "Lihat invoice & simpan PDF di sini ya kak:" : "View your invoice and save as PDF:", url],
    id ? cancelled ? "Terima kasih🤍" : "Terima kasih dear🤍" : "Thank you!",
  );
}
