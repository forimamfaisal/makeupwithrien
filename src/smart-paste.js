import { dates, parseWhatsAppBooking } from "./whatsapp-booking.js";
import { parseWholeMoney } from "./money.js";
import { matchingContact } from "./studio-records.js";

const labels = [
  ["name", /^(?:agency|perusahaan|nama perusahaan|legal name|billed to|invoice ditujukan kepada)$/i],
  ["brand", /^brand$/i], ["campaign", /^(?:campaign|kampanye)$/i],
  ["address", /^(?:alamat(?: penagihan)?|billing address|address)$/i], ["npwp", /^npwp(?: perusahaan)?$/i],
  ["finance", /^(?:attention|finance|pic finance|finance pic)$/i], ["contact", /^pic(?: marketing)?$/i],
  ["email", /^(?:email(?: finance)?|finance email)$/i], ["phone", /^(?:wa|no\.? wa|phone|telp)$/i],
  ["po", /^(?:no\.? )?(?:po|purchase order)$/i], ["contract", /^(?:no\.? )?(?:spk|kontrak|contract)$/i],
  ["paymentTerms", /^(?:payment terms|termin(?: pembayaran)?|payment)$/i],
];
const unique = list => {
  const values = [...new Set(list.filter(Boolean))];
  return values.length === 1 ? values[0] : undefined;
};
const identity = name => name?.trim().replace(/\s+/g," ").toLowerCase();
export function sameClient(record, contact) {
  return matchingContact(record,contact) || (identity(contact.name) && identity(record.name)===identity(contact.name));
}
export function matchBookings(bookings, { fields, bookingId }) {
  const contact = {phone:fields.phone?.value,email:fields.email?.value,name:fields.name?.value};
  return bookings.filter(b => ["pending","confirmed"].includes(b.status) &&
    (bookingId ? b.id === bookingId : sameClient(b,contact)));
}

function rupiah(raw) {
  const short = raw.match(/^(?:rp\.?\s*)?(\d+)(?:[.,](\d{1,2}))?\s*(rb|ribu|k|jt|juta)$/i);
  if (!short) return Number(parseWholeMoney(raw));
  return Number(short[1] + (short[2] || "").padEnd(/^j/i.test(short[3]) ? 6 : 3,"0"));
}

function category(text) {
  if (/\b(?:grab|gojek|gocar|taksi|taxi|tol|parkir|bensin|transport(?:asi)?)\b/i.test(text)) return "Transport";
  if (/\b(?:assistant|asisten|crew)\b/i.test(text)) return "Crew";
  if (/\b(?:vendor|hair\s*stylist|hairdo)\b/i.test(text)) return "Vendor";
  if (/\b(?:produk|foundation|lipstick|lipstik|bedak|makeup kit)\b/i.test(text)) return "Products";
  return "Other";
}

export function smartPaste(chat, services, today, currency = "IDR") {
  const parsed = parseWhatsAppBooking(chat,services,{today});
  const candidates = {};
  const items = [], amounts = [], paymentDates = [], shoots = [], posts = [], banks = [], times = [];
  const collect = (key,value) => (candidates[key] ??= []).push(value);
  let transfer = false;
  for (const [index,message] of parsed.messages.entries()) {
    for (const raw of message.text.split(/\n|;/)) {
      const line = raw.replace(/\*/g,"").trim().replace(/^[-•]\s+/,"");
      banks.push(line.match(/\b(?:BCA|BNI|BRI|Mandiri|CIMB Niaga|BSI|Permata|Jago|Danamon|SeaBank)\b/i)?.[0]);
      const [label,...parts] = line.split(/[:：]/);
      const field = labels.find(([,pattern]) => pattern.test(label.trim()));
      if (field && parts.length) {
        collect(field[0],parts.join(":").trim());
        continue;
      }
      if (/^(?:PT\.?|CV)\s+\S/i.test(line)) collect("name",line);
      if (/^(?:payment|termin) \d+ (?:hari|days)/i.test(line)) collect("paymentTerms",line);
      if (/^(?:shoot(?:ing)?|posting|post by|tanggal transfer|transfer date)\b/i.test(line)) {
        const day = unique(dates(line,message.date || today));
        if (typeof day === "string") {
          if (/^post/i.test(line)) posts.push(day);
          else if (/^shoot/i.test(line)) {
            const range = line.match(/(?:jam\s*|pukul\s*|\s)(\d\d?)(?:[:.](\d\d))?\s*[-–]\s*(\d\d?)(?:[:.](\d\d))?\s*(?:wib)?$/i);
            if (range) shoots.push({date:day,start:range[1].padStart(2,"0")+":"+(range[2] || "00"),
              end:range[3].padStart(2,"0")+":"+(range[4] || "00")});
          } else paymentDates.push(day);
        }
        continue;
      }
      if (/^(?:sub\s*total|total|jumlah|diskon|pph|ppn|npwp|rek(?:ening)?|no\.?|tanggal|nama|alamat|catatan|notes?|wa|https?|kamar|room|lokasi(?:nya)?)\b/i.test(line)) continue;
      const paid = /\b(?:(?:sudah|udah|sudah saya|telah)\s+(?:bayar|dp|transfer|tf|lunas)|bukti transfer|transferred|paid|transfer\s*:)/i.test(line);
      if (paid) {
        transfer = true;
        const detail = line.split(/\buntuk\b/i)[0];
        paymentDates.push(...dates(detail,message.date || today));
        times.push(detail.match(/\b(?:jam|pukul|at)\s+((?:[01]\d|2[0-3])[:.][0-5]\d)\b/i)?.[1].replace(".",":"));
      }
      if (currency !== "IDR") continue;
      // Account numbers, reference IDs and phone numbers are never payment amounts.
      const matches = [...line.matchAll(/(?<![\w./,+-])(?:rp\.?\s*|idr\s*)?\d+(?:[.,]\d+)*(?:\s*(?:rb|ribu|k|jt|juta))?(?![\w/]|[.,]\d)/gi)]
        .filter(m=>!/\b(?:rek(?:ening)?|ref(?:erensi)?|kamar|room|npwp|wa|hp|no|BCA|BRI|Mandiri)\W*$/i.test(line.slice(0,m.index)))
        .filter(([value]) => /[a-z]/i.test(value) || /^\d{1,3}(?:\.\d{3})+$|^\d{4,9}$/.test(value))
        .filter(([value]) => !/^(?:19|20)\d{2}$/.test(value));
      if (paid || /^(?:nominal|amount|dp|transfer|tf|ralat|sebesar|rp|idr|\d)/i.test(line))
        for (const [value] of matches) amounts.push(rupiah(value));
      if (matches.length !== 1 || paid || /(?:https?:\/\/|@[\w.-]+\.[a-z]+|\b(?:rek(?:ening)?|npwp|wa|hp|kamar|room)\b)/i.test(line)) continue;
      const match = matches[0];
      const amount = rupiah(match[0]);
      if (!amount || amount > 1e9 || !/^[.!]?$/.test(line.slice(match.index+match[0].length))) continue;
      const prefix = line.slice(0,match.index).trim();
      const quantity = prefix.match(/^(\d+)\s*x\s*/i);
      const description = prefix.slice(quantity?.[0].length || 0).replace(/[:@\s]+$/,"");
      if (!description || /[-+?]$|\b(?:atau|ralat|bukan|tidak|belum|transfer|dp|nominal)\b/i.test(description)) continue;
      items.push({description,amount,quantity:Number(quantity?.[1] || 1),category:category(description),message:index+1,
        ambiguous: Number(quantity?.[1]) > 1 && !prefix.endsWith("@")});
    }
  }
  const billing = {}, conflicts = [];
  for (const [key,values] of Object.entries(candidates)) {
    const value = unique(values);
    if (value) billing[key] = value;
    else if (values.some(Boolean)) conflicts.push(key);
  }
  const bookingId = unique(chat.toUpperCase().match(/\bBK-[A-F0-9]{8}\b/g) || []);
  const invoiceId = unique(chat.toUpperCase().match(/\bINV-[A-F0-9]{8}\b/g) || []);
  const brand = ["brand","campaign","po","contract","npwp","finance","name"].some(k=>candidates[k]);
  const expenses = /\b(?:pengeluaran|rincian biaya|expenses?|parkir|grab|gojek|asisten|assistant)\b/i.test(chat);
  let kind = "booking";
  if (/\b(?:batal(?:kan)?|cancel(?:lation)?)\s+(?:booking|appointment|jadwal)|\bbooking(?:nya)?\s+(?:batal|cancel)\b/i.test(chat)) kind = "cancel";
  else if (/\b(?:reschedule|ganti jadwal|pindah tanggal|ubah jadwal)\b/i.test(chat)) kind = "move";
  else if (transfer) kind = "payment";
  else if (brand) kind = "brand";
  else if (bookingId || /\b(?:pindah|ralat|ubah alamat)\b/i.test(chat)) kind = "update";
  else if (expenses && items.length) kind = "expenses";
  else if (/\b(?:invoice|tagihan)\b/i.test(chat)) kind = "invoice";
  else if (/\b(?:profil klien|client profile)\b/i.test(chat) || (!parsed.fields.date && parsed.fields.preferences)) kind = "client";
  const date = unique(paymentDates);
  return { ...parsed, kind, billing, conflicts, items, bookingId, invoiceId, amount:unique(amounts),
    bank:unique(banks),transferTime:unique(times),mentionsTax:/\bpph\s*21\b/i.test(chat),
    paymentDate:typeof date === "string" ? date : "", shoot:shoots.length === 1 ? shoots[0] : null, posting:unique(posts) || "" };
}
