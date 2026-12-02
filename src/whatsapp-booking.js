import { addDays, todayAtStudio } from "../shared/studio-time.js";

const months = [
  "jan januari january", "feb februari february", "mar maret march",
  "apr april", "mei may", "jun juni june", "jul juli july",
  "agu ags aug agustus august", "sep sept september", "okt oct oktober october",
  "nov november", "des dec desember december",
];
const weekdays = [
  "minggu ahad sunday", "senin monday", "selasa tuesday", "rabu wednesday",
  "kamis thursday", "jumat friday", "sabtu saturday",
];
const labels = /(?:^|[\n;])\s*(nama(?:\s+klien)?|(?:client\s+)?name|no\.?\s*(?:wa|hp|whatsapp)|nomor\s*(?:wa|hp|whatsapp)|whatsapp|phone(?:\s+number)?|alamat(?:\s+makeup)?|address|patokan|landmark|catatan|notes?)\s*[:：]\s*([^\n;]+)/gi;
const timestamp = /^(?:\[(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})[,]?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]m)?\]\s*|(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})[,]?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]m)?\s+-\s*)(?:(.{1,100}?):\s*)?(.*)$/i;

function isoDate(year, month, day) {
  if (year < 100) year += 2000;
  const value = [year, month, day].map((part) => String(part).padStart(2, "0")).join("-");
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value ? value : "";
}

function timestampDate(value) {
  const [a, b, c] = value.split(/[./-]/);
  return a.length === 4 ? isoDate(+a, +b, +c) : isoDate(+c, +b, +a);
}

function splitMessages(chat) {
  const messages = [];
  for (const line of chat.replace(/[\u200e\u200f\u202f]/g, " ").split(/\r?\n/)) {
    const match = line.trim().match(timestamp);
    if (match) {
      messages.push({ date: timestampDate(match[1] || match[2]), sender: match[3], text: match[4] });
    } else if (line.trim()) {
      const previous = messages.at(-1);
      if (previous?.date) previous.text += "\n" + line.trim();
      else messages.push({ text: line.trim() });
    }
  }
  return messages.filter(({ text }) => text.trim());
}

function nextDate(month, day, year, anchor) {
  if (year) return isoDate(+year, month, +day);
  const referenceYear = Number(anchor.slice(0, 4));
  const candidate = isoDate(referenceYear, month, +day);
  return candidate && candidate < anchor
    ? isoDate(referenceYear + 1, month, +day)
    : candidate;
}

function dates(text, anchor) {
  const options = text.split(/\b(?:atau|or)\b/i);
  if (options.length > 1) return options.flatMap((option) => dates(option, anchor));
  const explicit = [];
  for (const match of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g)) {
    const [day, month, year] = match[0].split("/");
    explicit.push(month ? nextDate(+month, day, year, anchor) : timestampDate(day));
  }
  for (const match of text.matchAll(/\b(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}|\d{2})\b(?![.:]\d))?/gi)) {
    const month = months.findIndex((names) => names.split(" ").includes(match[2].toLowerCase())) + 1;
    if (month) explicit.push(nextDate(month, match[1], match[3], anchor));
  }
  if (explicit.length) return explicit.filter(Boolean);
  const relative = [];
  for (const match of text.matchAll(/\b(day after tomorrow|tomorrow|besok|lusa)\b/gi)) {
    relative.push(addDays(anchor, /^(?:tomorrow|besok)$/i.test(match[0]) ? 1 : 2));
  }
  if (relative.length) return relative;
  const currentDay = new Date(anchor + "T00:00:00Z").getUTCDay();
  return text.toLowerCase().match(/\b[a-z]+\b/g)?.flatMap((word) => {
    const day = weekdays.findIndex((names) => names.split(" ").includes(word));
    return day < 0 ? [] : [addDays(anchor, (day - currentDay + 7) % 7)];
  }) ?? [];
}

const normalize = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const includesWords = (text, words) => words && (" " + text + " ").includes(" " + words + " ");
const categoryAliases = {
  "The Bride": /\b(?:bridal|pengantin)\b/i,
  "The Graduate": /\b(?:graduation|wisuda)\b/i,
  "The Companion": /\b(?:pendamping wisuda|graduation companion)\b/i,
  "The Guest": /\b(?:bridesmaids?|tamu(?: undangan)?|wedding guest)\b/i,
  "The Moments": /\b(?:photoshoot|prewedding|siraman|aqiqah|mitoni)\b/i,
};

function serviceMatches(text, services) {
  const normalized = normalize(text);
  const exact = services.filter(({ name }) => includesWords(normalized, normalize(name)));
  if (exact.length) {
    const distinct = exact.filter(({ name }) => !exact.some((other) =>
      other.name !== name && includesWords(normalize(other.name), normalize(name)) &&
      !includesWords(normalized.replaceAll(normalize(other.name), " "), normalize(name))));
    return distinct.flatMap(({ id, name, category }) => {
      const base = normalize(name);
      const requestsRetouch = !/\bretouch\b/i.test(name) &&
        ["retouch", "with retouch", "dengan retouch", "pakai retouch", "plus retouch", "tambah retouch"]
          .some((modifier) => includesWords(normalized, base + " " + modifier));
      if (!requestsRetouch) return [id];
      const hair = /(?:hairdo|hijabdo)/i.test(name.slice(category?.length ?? 0));
      const upgrades = services.filter((item) => {
        const variant = item.name.slice(category?.length ?? 0);
        return item.category === category && /\bretouch\b/i.test(variant) &&
          /(?:hairdo|hijabdo)/i.test(variant) === hair;
      });
      return upgrades.length === 1 ? [upgrades[0].id] : [];
    });
  }
  const named = services.filter(({ category }) => category &&
    category.split("/").some((part) => includesWords(normalized, normalize(part))));
  const pool = named.length ? named : services.filter(({ category }) =>
    categoryAliases[category]?.test(text) ||
    (/^engagement/i.test(category) && /\b(?:lamaran|tunangan)\b/i.test(text)));
  const hair = /\b(?:hairdo|hijabdo)\b/i.test(text);
  const only = /\b(?:makeup only|make up only|makeup saja|make up saja|mua saja)\b/i.test(text);
  const retouch = /\bretouch\b/i.test(text) && !/\b(?:tanpa|no|without)\s+retouch\b/i.test(text);
  if (pool.length === 1 && !hair && !retouch) return [pool[0].id];
  if (!hair && !only && !retouch) return [];
  const variants = pool.filter(({ name, category }) => {
    const variant = name.slice(category.length);
    return /retouch/i.test(variant) === retouch &&
      (hair ? /(?:hairdo|hijabdo)/i.test(variant) : !/(?:hairdo|hijabdo)/i.test(variant));
  });
  return variants.length === 1 ? [variants[0].id] : [];
}

function phoneNumbers(text) {
  return Array.from(text.matchAll(/(?:^|[^\w+])((?:\+?62[ .-]*8|08)(?:[ .()-]*\d){7,11}?)(?=[ .()-]+(?:\+?62[ .-]*8|08)|(?![ .()-]*\d))/g), ([, number]) => {
    const digits = number.replace(/\D/g, "");
    return digits.startsWith("62") ? "+" + digits : "+62" + digits.slice(1);
  });
}

function readyTimes(text) {
  const times = [];
  for (const match of text.matchAll(/\b(?:ready(?:\s+by)?|siap|selesai|finish(?:ed)?)(?:\s+(?:by|at|paling lambat|jam|pukul|sebelum|maksimal))*\s*[:=]?\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(am|pm|pagi|siang|sore|malam))?(?![\w:]|\.\d)/gi)) {
    let hour = +match[1];
    const minute = +(match[2] || 0);
    const period = match[3]?.toLowerCase();
    if (["am", "pm"].includes(period) && (hour < 1 || hour > 12)) continue;
    if (hour === 12 && ["am", "malam"].includes(period)) hour = 0;
    else if (hour > 0 && hour < 12 && ["pm", "siang", "sore", "malam"].includes(period)) hour += 12;
    if (hour < 24 && minute < 60) times.push([hour, minute].map((n) => String(n).padStart(2, "0")).join(":"));
  }
  return times;
}

export function parseWhatsAppBooking(chat, services, { now = new Date() } = {}) {
  const today = todayAtStudio(undefined, now);
  const messages = splitMessages(chat);
  const active = services.filter(({ active }) => active === undefined || active);
  const matches = new Map();
  const collect = (field, value, message, priority = 0) => {
    if (!value) return;
    const current = matches.get(field);
    if (!current || priority > current.priority) {
      matches.set(field, { priority, values: new Map([[value, message]]) });
    } else if (priority === current.priority && !current.values.has(value)) {
      current.values.set(value, message);
    }
  };
  const senders = new Set(messages.map(({ sender }) => sender).filter(Boolean));
  if (senders.size === 1) {
    const sender = [...senders][0];
    const message = messages.findIndex((item) => item.sender === sender) + 1;
    if (sender.length <= 100 && /\p{L}/u.test(sender) && !/^\s*(?:rien|byriendiaa)\s*$/i.test(sender)) {
      collect("name", sender, message);
    }
  }
  messages.forEach(({ date, text }, index) => {
    const number = index + 1;
    const collectHere = (field, value, priority) => collect(field, value, number, priority);
    const labeledPhones = [];
    const details = text.replace(labels, (_, label, raw) => {
      const value = raw.trim();
      if (/^(?:nama|.*name)/i.test(label) && value.length <= 100) collectHere("name", value, 1);
      if (/^(?:no|phone|whatsapp)/i.test(label)) labeledPhones.push(...phoneNumbers(value));
      if (/^(?:alamat|address)/i.test(label)) collectHere("address", value, 1);
      if (/^(?:patokan|landmark)/i.test(label)) collectHere("patokan", value, 1);
      if (/^(?:catatan|notes?)/i.test(label)) collectHere("notes", value, 1);
      return "\n";
    });
    const name = details.match(/\b(?:nama saya|my name is|atas nama|a\/?n)\s+([^\n,.;!?]+)/i)?.[1]?.trim();
    if (name && name.length <= 100) collectHere("name", name, 1);
    for (const phone of [...labeledPhones, ...phoneNumbers(details)]) {
      collectHere("phone", phone, labeledPhones.length ? 1 : 0);
    }
    const address = details.match(/\b((?:jl\.?|jalan)\s+[^\n;]+)/i)?.[1];
    if (address) collectHere("address", address.split(/[,\s]+(?:patokan|landmark)\b/i)[0].trim());
    collectHere("patokan", details.match(/\b(?:patokan(?:nya)?|landmark)\s*[:=]?\s+([^\n;]+)/i)?.[1]?.trim());
    for (const value of dates(details, date || today)) collectHere("date", value);
    for (const value of readyTimes(details)) collectHere("readyBy", value);
    for (const match of details.matchAll(/\b(\d{1,2}|satu|dua|tiga|empat|lima|one|two|three|four|five)\s*(?:orang|people|person|pax|org)\b/gi)) {
      const value = Number(match[1]) || ["satu one", "dua two", "tiga three", "empat four", "lima five"]
        .findIndex((words) => words.split(" ").includes(match[1].toLowerCase())) + 1;
      if (value > 0) collectHere("partySize", String(value));
    }
    for (const id of serviceMatches(details, active)) collectHere("serviceId", String(id));
  });

  const fields = {};
  for (const [field, { values }] of matches) {
    if (values.size === 1) {
      const [[value, message]] = values;
      fields[field] = { value, message };
    } else {
      fields[field] = { conflict: true };
    }
  }
  return { fields, messages };
}
