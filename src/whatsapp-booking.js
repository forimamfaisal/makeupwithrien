import { addDays, todayAtStudio } from "../shared/studio-time.js";
import { parseWholeMoney } from "./money.js";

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
const labels = /(?:^|[\n;])[^\S\n]*(nama(?:[^\S\n]+klien)?|(?:client[^\S\n]+)?name|no\.?[^\S\n]*(?:wa|hp|whatsapp)|nomor[^\S\n]*(?:wa|hp|whatsapp)|whatsapp|phone(?:[^\S\n]+number)?|alamat(?:[^\S\n]+(?:makeup|lokasi))?|address|patokan|landmark|catatan|notes?|tanggal|selesai[^\S\n]+makeup[^\S\n]+jam|makeup[^\S\n]+untuk|pax|\+?[^\S\n]*hairdo[^\S\n]*\/[^\S\n]*hijabdo|\+?[^\S\n]*retouch)[^\S\n]*(?:\n[^\S\n]*)?[:：][^\S\n]*([^\n;]*)/gi;
const timestamp = /^(?:\[(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})[,]?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]m)?\]\s*|(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})[,]?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]m)?\s+-\s*)(?:(.{1,100}?):\s*)?(.*)$/i;
const ambiguousDate = (key) => ({ key, check: "Check: confirm the exact date and year" });
const ambiguousTime = (key) => ({ key, check: "Check: morning or evening?" });
const ambiguousService = { key: "service", check: "Check: confirm the package and add-ons" };
const ambiguousAddOns = { key: "add-ons", check: "Check add-ons" };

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
    const match = line.trim().replace(/^\[(\d{1,2}[:.]\d{2}(?::\d{2})?(?:\s*[ap]m)?),?\s+(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})\]/i,"[$2 $1]").match(timestamp);
    if (match) {
      messages.push({ date: timestampDate(match[1] || match[2]), sender: match[3], text: match[4] });
    } else if (line.trim()) {
      const previous = messages.at(-1);
      if (previous) previous.text += "\n" + line.trim();
      else messages.push({ text: line.trim() });
    }
  }
  return messages.filter(({ text }) => text.trim());
}

function bookingDate(month, day, year) {
  if (!year || year.length !== 4) return isoDate(2028, month, +day) ? ambiguousDate(`${month}/${day}/${year ?? ""}`) : "";
  return isoDate(+year, month, +day);
}

export function dates(text, anchor) {
  const options = text.split(/\b(?:atau|or)\b/i);
  if (options.length > 1) return options.flatMap((option) => dates(option, anchor));
  const words = text.toLowerCase().match(/\b[a-z]+\b/g) ?? [];
  const namedDays = weekdays.flatMap((names, day) =>
    names.split(" ").some((word) => words.includes(word)) ? [day] : []);
  const verifyWeekday = (value) => typeof value === "string" && value && namedDays.length &&
    !namedDays.every((day) => day === new Date(value + "T00:00:00Z").getUTCDay())
    ? ambiguousDate(value) : value;
  const explicit = [];
  for (const match of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g)) {
    const [day, month, year] = match[0].split("/");
    explicit.push(!month ? timestampDate(day) :
      +day >= 1 && +day <= 12 && +month >= 1 && +month <= 12 && +day !== +month
        ? ambiguousDate(match[0]) : bookingDate(+month, day, year));
  }
  for (const match of text.matchAll(/\b(\d{1,2})\s+([a-z]+)\.?(?:\s+(\d{4}|\d{2})\b(?![.:]\d))?/gi)) {
    const month = months.findIndex((names) => names.split(" ").includes(match[2].toLowerCase())) + 1;
    if (month) explicit.push(bookingDate(month, match[1], match[3]));
  }
  if (explicit.length) return explicit.filter(Boolean).map(verifyWeekday);
  const relative = [];
  for (const match of text.matchAll(/\b(day after tomorrow|tomorrow|besok|lusa)\b/gi)) {
    relative.push(addDays(anchor, /^(?:tomorrow|besok)$/i.test(match[0]) ? 1 : 2));
  }
  if (relative.length) return relative.map(verifyWeekday);
  return namedDays.map((day) => ambiguousDate("weekday:" + day));
}

const normalize = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const includesWords = (text, words) => words && (" " + text + " ").includes(" " + words + " ");
function categoryServices(text, services) {
  const normalized = normalize(text);
  return services.filter(({ category }) => category && includesWords(normalized, normalize(category)));
}

function variantOptions({ name, category }) {
  const variant = name.slice(category?.length ?? 0);
  return { hair: /(?:hairdo|hijabdo)/i.test(variant), retouch: /\bretouch\b/i.test(variant) };
}

function serviceMatches(text, services) {
  const normalized = normalize(text);
  const exact = services.filter(({ name }) => includesWords(normalized, normalize(name)));
  let remaining = " " + normalized + " ";
  for (const name of exact.map((item) => normalize(item.name)).sort((a, b) => b.length - a.length)) {
    const words = " " + name + " ";
    while (remaining.includes(words)) remaining = remaining.replace(words, " ");
  }
  if (/\b(?:retouch|hairdo|hijabdo)\b/.test(remaining)) return { ids: [], checkAddOns: true };
  if (exact.length) {
    const distinct = exact.filter(({ name }) => !exact.some((other) =>
      other.name !== name && includesWords(normalize(other.name), normalize(name)) &&
      !includesWords(normalized.replaceAll(normalize(other.name), " "), normalize(name))));
    return { ids: distinct.map(({ id }) => id) };
  }
  const only = /\b(?:makeup only|make up only|makeup saja|make up saja|mua saja)\b/i.test(text);
  if (!only) return { ids: [] };
  const variants = categoryServices(text, services).filter((item) => {
    const options = variantOptions(item);
    return !options.retouch && !options.hair;
  });
  return { ids: variants.length === 1 ? [variants[0].id] : [] };
}

function phoneNumbers(text) {
  const prefix = "(?:\\+?62[ .-]*8|08)";
  const digit = "(?:[ .()-]*\\d)";
  const phone = new RegExp(`(?:^|[^\\w+])(${prefix}${digit}{7,11})(?=[ .()-]+\\s*${prefix}${digit}{7}|[ \\t]+${prefix}${digit}{7}|(?![ .()-]*\\d))`, "g");
  return Array.from(text.matchAll(phone), ([, number]) => {
    const digits = number.replace(/\D/g, "");
    return digits.startsWith("62") ? "+" + digits : "+62" + digits.slice(1);
  });
}

function readyTimes(text) {
  text = text.replace(/\bjam\s+(\d{1,2}(?:[.:]\d{2})?\s*(?:pagi|siang|sore|malam|am|pm)?)\s+(?:(?:udah|sudah|harus)\s+)*(?:selesai|ready|siap)\b/gi, "ready $1");
  const [first, ...alternatives] = text.split(/\b(?:atau|or)\b/i);
  if (alternatives.length) {
    const initial = readyTimes(first);
    return initial.concat(alternatives.flatMap((option) =>
      readyTimes(initial.length && /^\s*\d/.test(option) ? "Ready by " + option : option)));
  }
  const times = [];
  for (const match of text.matchAll(/\b(?:ready(?:\s+by)?|siap|selesai|finish(?:ed)?)(?:\s+(?:by|at|paling lambat|jam|pukul|sebelum|maksimal))*\s*[:=]?\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(am|pm|pagi|siang|sore|malam))?(?![\w:]|\.\d)/gi)) {
    let hour = +match[1];
    const minute = +(match[2] || 0);
    const period = match[3]?.toLowerCase();
    if (["am", "pm"].includes(period) && (hour < 1 || hour > 12)) continue;
    if (hour === 12 && ["am", "malam"].includes(period)) hour = 0;
    else if (hour > 0 && hour < 12 && ["pm", "siang", "sore", "malam"].includes(period)) hour += 12;
    if (hour < 24 && minute < 60) {
      const time = [hour, minute].map((n) => String(n).padStart(2, "0")).join(":");
      times.push(!period && hour > 0 && hour < 12 ? ambiguousTime(time) : time);
    }
  }
  return times;
}

const countNames = ["satu one", "dua two", "tiga three", "empat four", "lima five"];
const countValue = (text) => /^\d+$/.test(text) ? Number(text) :
  countNames.findIndex((words) => words.split(" ").includes(text.toLowerCase())) + 1;
const templateCount = (text) => {
  const count = text.match(/^(\d{1,2}|satu|dua|tiga|empat|lima|one|two|three|four|five)(?:\s*(?:orang|people|person|pax|org))?\.?$/i);
  return count ? countValue(count[1]) : null;
};

function addOnRequest(value, party, isHair = false) {
  if (!value) return undefined;
  if (/^(?:-|tidak|no|nggak|gak|enggak|tanpa|none)$/i.test(value)) return false;
  if (/^(?:ya|iya|yes|mau)$/i.test(value) || (isHair && /^(?:hairdo|hijabdo)$/i.test(value))) return true;
  const count = templateCount(value);
  if (count === 0) return false;
  if (count !== null && count === party) return true;
  return null;
}

function templatePackage({ occasion, hair, retouch, party }, services) {
  const { ids, checkAddOns } = serviceMatches(occasion ?? "", services);
  const matchingIds = new Set(ids);
  const exact = services.filter(({ id }) => matchingIds.has(id));
  const pool = exact.length ? services.filter(({ category }) => category === exact[0].category) :
    occasion ? services.filter(({ category }) => normalize(category ?? "") === normalize(occasion)) : [];
  const category = new Set(pool.map((item) => item.category));
  const hairRequest = addOnRequest(hair, party, true);
  const retouchRequest = addOnRequest(retouch, party);
  const bridalHair = hairRequest === true && category.size === 1 && category.has("The Bride");
  let variants = [];
  if (exact.length === 1 && category.size === 1 && hairRequest !== null && retouchRequest !== null) {
    if (hairRequest === undefined && retouchRequest === undefined) {
      variants = exact;
    } else {
      const base = variantOptions(exact[0]);
      if (!(base.hair && hairRequest === false) && !(base.retouch && retouchRequest === false)) {
        variants = pool.filter((item) => {
          const choice = variantOptions(item);
          return choice.hair === (bridalHair ? false : hairRequest ?? base.hair) &&
            choice.retouch === (retouchRequest ?? base.retouch);
        });
      }
    }
  } else if (!exact.length && category.size === 1 && typeof hairRequest === "boolean" && typeof retouchRequest === "boolean") {
    variants = pool.filter((item) => {
      const choice = variantOptions(item);
      return choice.hair === (bridalHair ? false : hairRequest) && choice.retouch === retouchRequest;
    });
  }
  const id = checkAddOns ? ambiguousAddOns : variants.length === 1 ? String(variants[0].id) :
    exact.length > 0 || category.size > 0 ? ambiguousService : "";
  const found = typeof id === "string" && !!id;
  return {
    id,
    notes: [
      !found && occasion && "Makeup untuk: " + occasion,
      (!found || bridalHair) && hairRequest !== false && hair && "Hairdo / Hijabdo: " + hair +
        (bridalHair ? " (add-on stylist bridal terpisah; konfirmasi & hitung biaya tersendiri)" : ""),
      !found && retouchRequest !== false && retouch && "Retouch: " + retouch,
    ].filter(Boolean),
  };
}

function transportQuote(line) {
  const label = /\btransport(?:asi|nya|\s+fee)?\b\s*[:=：]?\s*/i.exec(line);
  if (!label) return;
  const rest = line.slice(label.index + label[0].length);
  const abbreviated = rest.match(/^(?:rp\.?\s*)?(\d{1,6})\s*(?:rb|ribu|k)(?:\s+(?:ya|kak)){0,2}[.,!]?$/i);
  if (abbreviated && /^(?:biaya\s+)?$/i.test(line.slice(0,label.index))) return String(Number(abbreviated[1])*1000);
  const amount = rest.match(/^((?:rp\.?|idr)?\s*\d(?:[\d.,]*\d)?)[.,!]?(?:\s+(?:ya|kak)){0,2}[.,!]?$/i);
  if (amount && /^(?:biaya\s+)?$/i.test(line.slice(0, label.index))) {
    const fee = parseWholeMoney(amount[1]);
    if (fee && Number(fee) <= 1000000000) return fee;
  }
  const currency = /\b(?:rp\.?|idr)\s*\d/i.test(rest);
  const thousands = /\b(?:\d{1,3}[.,]\d{3}|\d[\d.,]*\s*(?:k|rb|ribu))\b/i.test(rest);
  const revised = rest.replace(/^(?:(?:jadi|menjadi|ralat|sekarang|is|now|instead)\s+)*/i, "");
  const priceOrWaiver = /^(?:\d{4,}|gratis|free|waived|nol|0)(?:\s+(?:ya|kak))*[.,!]?$/i.test(revised);
  if (amount || currency || thousands || priceOrWaiver) {
    return { key: "transport", check: "Check the transport fee in the chat" };
  }
}

function splitAddress(value) {
  return value.split(/(?:\s*,\s*(?:patokan(?:nya)?|landmark)(?:\s*[:=：]\s*|\s+)|\s+(?:patokan(?:nya)?|landmark)\s*[:=：]\s*)/i, 2);
}

export function parseWhatsAppBooking(chat, services, { now = new Date(), today = todayAtStudio(undefined, now) } = {}) {
  const messages = splitMessages(chat);
  const active = services.filter(({ active }) => active === undefined || active);
  const matches = new Map();
  const addOnSources = [];
  const template = { occasion: new Map(), hair: new Map(), retouch: new Map(), party: new Map() };
  const collect = (field, value, sources) => {
    if (!value) return;
    const key = typeof value === "object" ? value.check + ":" + value.key : value;
    if (!matches.has(field)) matches.set(field, new Map());
    const values = matches.get(field);
    if (!values.has(key)) values.set(key, [value, sources]);
  };
  messages.forEach(({ date, text }, index) => {
    const number = index + 1;
    const collectHere = (field, value) => collect(field, value, [number]);
    const recordTemplate = (field, value) => {
      if (!template[field].has(value)) template[field].set(value, number);
    };
    const notes = [];
    for (const [,label,value] of text.matchAll(/(?:^|[\n;])[ \t]*(e-?mail|(?:foundation )?shade|preferensi makeup|makeup preferences)[ \t]*[:：][ \t]*([^;\n]+)/gi)) {
      const field = /^e/i.test(label) ? "email" : /shade/i.test(label) ? "shade" : "preferences";
      collectHere(field,value.trim());
    }
    for (const [url] of text.matchAll(/https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.[a-z.]+\/|(?:www\.)?google\.[a-z.]+\/maps)[^\s<>]*/gi))
      collectHere("maps_url",url.replace(/[.,!]+$/,""));
    const details = text.replace(labels, (_, label, raw) => {
      const key = normalize(label);
      const value = raw.trim();
      if (/^(?:nama|.*name)/.test(key)) {
        if (value.length <= 100 && value !== "-") collectHere("name", value);
      }
      if (/^(?:no|phone|whatsapp)/i.test(label)) {
        for (const phone of phoneNumbers(value)) collectHere("phone", phone);
      }
      if (/^(?:alamat|address)/.test(key)) {
        const [address, patokan] = splitAddress(value);
        collectHere("address", address.trim());
        collectHere("patokan", patokan?.trim());
      }
      if (/^(?:patokan|landmark)/i.test(label)) collectHere("patokan", value);
      if (/^(?:catatan|notes?)/i.test(label) && value) notes.push(value);
      if (key === "tanggal") {
        if (/^\d{1,2}$/.test(value)) collectHere("date", ambiguousDate(value));
        else for (const day of dates(value, date || today)) collectHere("date", day);
      }
      if (key === "selesai makeup jam") {
        for (const time of readyTimes("Ready by " + value)) collectHere("readyBy", time);
      }
      if (key === "pax") {
        const count = templateCount(value);
        if (count > 0) {
          recordTemplate("party", count);
          collectHere("partySize", String(count));
        }
      }
      if (key === "makeup untuk" && value && value !== "-") recordTemplate("occasion", value);
      if (key === "hairdo hijabdo" && value) recordTemplate("hair", value);
      if (key === "retouch" && value) recordTemplate("retouch", value);
      return "\n";
    });
    collectHere("notes", notes.join("\n"));
    for (const line of details.split("\n")) {
      collectHere("transport", transportQuote(line));
      const name = line.match(/\b(?:nama saya|my name is|atas nama|a\/?n)\s+([^,.;!?]+)/i)?.[1]
        ?.split(/\s+(?:tanggal|tgl|jam|sebesar|untuk)\b/i)[0].trim().replace(/\s+ya kak$/i,"");
      if (name && name.length <= 100) collectHere("name", name);
      for (const value of dates(line, date || today)) collectHere("date", value);
      const street = line.match(/\b((?:jl\.?|jalan)\s+[^;]+)/i)?.[1];
      if (!street) collectHere("address",line.match(/\b(?:lokasinya di|pindah (?:hotel )?ke|alamat(?:nya)? jadi)\s+([^;!?\n]+)/i)?.[1]
        ?.replace(/[.,\s]+$/,"").replace(/\s+ya kak$/i,""));
      if (street) {
        const [address, patokan] = splitAddress(street);
        collectHere("address", address.trim());
        collectHere("patokan", patokan?.trim());
      }
      for (const [, patokan] of line.matchAll(/(?:^|;)\s*(?:patokan(?:nya)?|landmark)(?:\s*[:=：]\s*|\s+)([^;]+)/gi)) {
        collectHere("patokan", patokan.trim());
      }
      const { ids, checkAddOns } = serviceMatches(line, active);
      if (checkAddOns) addOnSources.push(number);
      for (const id of ids) collectHere("serviceId", String(id));
    }
    for (const phone of phoneNumbers(details)) collectHere("phone", phone);
    for (const value of readyTimes(details)) collectHere("readyBy", value);
    for (const match of details.matchAll(/\b(\d{1,2}|satu|dua|tiga|empat|lima|one|two|three|four|five)\s*(?:orang|people|person|pax|org)\b/gi)) {
      const value = countValue(match[1]);
      if (value > 0) collectHere("partySize", String(value));
    }
  });

  if (template.occasion.size || template.hair.size || template.retouch.size) {
    const entries = Object.entries(template);
    const sources = [...new Set(entries.flatMap(([, values]) => [...values.values()]))].sort((a, b) => a - b);
    if (entries.some(([, values]) => values.size > 1)) {
      collect("serviceId", ambiguousService, sources);
      const options = [["Makeup untuk", template.occasion], ["Hairdo / Hijabdo", template.hair], ["Retouch", template.retouch]];
      collect("notes", options.filter(([, values]) => values.size)
        .map(([label, values]) => label + ": " + [...values.keys()].join(" / ")).join("\n"), sources);
    } else {
      const input = Object.fromEntries(entries.map(([key, values]) => [key, values.keys().next().value]));
      const matchesFromChat = matches.get("serviceId");
      if (!input.occasion && matchesFromChat?.size === 1) {
        const [[id, chatSources]] = matchesFromChat.values();
        const service = active.find((item) => String(item.id) === id);
        if (service) {
          input.occasion = service.name;
          sources.push(...chatSources);
          matches.delete("serviceId");
        }
      }
      const { id, notes } = templatePackage(input, active);
      if (id === ambiguousAddOns) addOnSources.push(...sources);
      else collect("serviceId", id, sources);
      collect("notes", notes.join("\n"), sources);
    }
  }

  if (addOnSources.length) {
    const serviceMatches = matches.get("serviceId");
    if (serviceMatches) {
      for (const [, sources] of serviceMatches.values()) addOnSources.push(...sources);
      matches.delete("serviceId");
    }
    collect("serviceId", ambiguousAddOns, addOnSources);
  }

  const provenance = (sources) => {
    const unique = [...new Set(sources)].sort((a, b) => a - b);
    return unique.length === 1 ? { message: unique[0] } : { messages: unique };
  };
  const fields = {};
  for (const [field, values] of matches) {
    if (values.size === 1) {
      const [[value, sources]] = values.values();
      fields[field] = { ...(typeof value === "object" ? { check: value.check } : { value }), ...provenance(sources) };
    } else if (field === "notes") {
      const notes = [...values.values()].sort(([, a], [, b]) => Math.min(...a) - Math.min(...b));
      fields[field] = { value: notes.map(([note]) => note).join("\n"), ...provenance(notes.flatMap(([, sources]) => sources)) };
    } else {
      fields[field] = { conflict: true };
    }
  }
  return { fields, messages };
}
