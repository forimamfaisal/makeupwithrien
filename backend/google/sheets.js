import { DEFAULT_STUDIO_TIMEZONE } from "../../shared/studio-time.js";
import { googleScopes } from "./oauth.js";

const driveFileScope = "https://www.googleapis.com/auth/drive.file";
googleScopes.push(driveFileScope);
export const SHEETS_STATUS_KEY = "auth_google_sheet";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const TITLE = "byriendiaa Studio copy";

const studioTime = (value, timezone) => {
  if (!value) return "";
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : value.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
};

async function rows(database, sql) {
  return (await database.prepare(sql).all()).results;
}

async function readSetting(database, key) {
  const row = await database.prepare("SELECT value FROM settings WHERE key=?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}

export async function sheetsStatus(database) {
  return (await readSetting(database, SHEETS_STATUS_KEY)) || {};
}

async function saveStatus(database, status) {
  await database
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(SHEETS_STATUS_KEY, JSON.stringify(status))
    .run();
}

export async function sheetsSnapshot(database, now = new Date()) {
  const timezone = (await readSetting(database, "timezone")) || DEFAULT_STUDIO_TIMEZONE;
  const at = (value) => studioTime(value, timezone);
  const [bookings, invoices, payments, expenses] = await Promise.all([
    rows(database, `SELECT id, date, time, status, name, phone, email, service_name, party_size, price,
      duration, ready_by, address, patokan, maps_url, notes, created_at FROM bookings ORDER BY date, time, id`),
    rows(database, `SELECT id, booking_id, client, phone, email, description, date, due, amount, paid,
      shared_at, created_at, cancelled_at FROM invoices WHERE deleted_at IS NULL ORDER BY date, created_at, id`),
    rows(database, `SELECT p.id, p.invoice_id, i.client, p.date, p.amount, p.voided_at, p.void_reason
      FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id ORDER BY p.date, p.id`),
    rows(database, "SELECT id, date, category, description, amount FROM expenses ORDER BY date, id"),
  ]);
  return [
    {
      title: "About",
      values: [
        ["byriendiaa Studio copy"],
        ["Copied from Studio", at(now.toISOString()) + " " + timezone],
        ["This sheet is replaced every night at 02:00. Make changes in Studio; edits here are overwritten."],
      ],
    },
    {
      title: "Bookings",
      values: [
        ["Reference", "Date", "Time", "Status", "Client", "Phone", "Email", "Package", "Pax", "Price",
          "Duration (min)", "Ready by", "Address", "Patokan", "Maps link", "Notes", "Requested at"],
        ...bookings.map((b) => [b.id, b.date, b.time, b.status, b.name, b.phone, b.email, b.service_name,
          b.party_size, b.price, b.duration, b.ready_by, b.address, b.patokan, b.maps_url, b.notes, at(b.created_at)]),
      ],
    },
    {
      title: "Invoices",
      values: [
        ["Invoice", "Booking", "Client", "Phone", "Email", "Description", "Invoice date", "Due",
          "Amount", "Paid", "Balance", "Shared at", "Created at", "Cancelled at"],
        ...invoices.map((i) => [i.id, i.booking_id || "", i.client, i.phone, i.email, i.description, i.date,
          i.due, i.amount, i.paid, i.cancelled_at ? 0 : i.amount - i.paid, at(i.shared_at), at(i.created_at), at(i.cancelled_at)]),
      ],
    },
    {
      title: "Payments",
      values: [
        ["Payment", "Invoice", "Client", "Date", "Amount", "Voided at", "Void reason"],
        ...payments.map((p) => [p.id, p.invoice_id, p.client || "", p.date, p.amount, at(p.voided_at),
          p.void_reason || ""]),
      ],
    },
    {
      title: "Expenses",
      values: [
        ["Expense", "Date", "Category", "Description", "Amount"],
        ...expenses.map((e) => [e.id, e.date, e.category, e.description, e.amount]),
      ],
    },
  ];
}

const failed = "Google Sheets could not save the copy.";
const sheetsClient = (googleRequest, accessToken) => (url, { method = "GET", body } = {}, accept) =>
  googleRequest(url, {
    method,
    headers: { Authorization: "Bearer " + accessToken, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, failed, undefined, accept);

const tabProperties = (title, index) => ({
  title,
  index,
  gridProperties: { frozenRowCount: title === "About" ? 0 : 1 },
});

const protect = (sheetId) => ({
  addProtectedRange: {
    protectedRange: {
      range: { sheetId },
      description: "Studio copy. Make changes in Studio.",
      warningOnly: true,
    },
  },
});

async function prepareSpreadsheet(google, spreadsheetId, titles) {
  if (spreadsheetId) {
    const sheet = await google(
      `${API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetUrl,sheets.properties(sheetId,title)`, {}, [403, 404]);
    if (!sheet.status) {
      const existing = new Set(sheet.sheets.map((s) => s.properties.title));
      const missing = titles.filter((title) => !existing.has(title));
      if (missing.length) {
        const added = await google(`${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
          method: "POST",
          body: {
            requests: missing.map((title) => ({ addSheet: { properties: tabProperties(title, titles.indexOf(title)) } })),
          },
        });
        await google(`${API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
          method: "POST",
          body: { requests: added.replies.map((reply) => protect(reply.addSheet.properties.sheetId)) },
        });
      }
      return { spreadsheetId, spreadsheetUrl: sheet.spreadsheetUrl };
    }
  }
  const created = await google(API, {
    method: "POST",
    body: {
      properties: { title: TITLE },
      sheets: titles.map((title, index) => ({ properties: tabProperties(title, index) })),
    },
  });
  await google(`${API}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`, {
    method: "POST",
    body: { requests: created.sheets.map((s) => protect(s.properties.sheetId)) },
  });
  return { spreadsheetId: created.spreadsheetId, spreadsheetUrl: created.spreadsheetUrl };
}

export async function copyToGoogleSheet({ database, accessToken, googleRequest, now = new Date() }) {
  const google = sheetsClient(googleRequest, accessToken);
  const previous = await sheetsStatus(database);
  try {
    const tabs = await sheetsSnapshot(database, now);
    const titles = tabs.map((tab) => tab.title);
    const { spreadsheetId, spreadsheetUrl } = await prepareSpreadsheet(google, previous.spreadsheetId, titles);
    const base = `${API}/${encodeURIComponent(spreadsheetId)}/values`;
    await google(`${base}:batchClear`, {
      method: "POST",
      body: { ranges: titles.map((title) => `'${title}'`) },
    });
    await google(`${base}:batchUpdate`, {
      method: "POST",
      body: {
        valueInputOption: "RAW",
        data: tabs.map((tab) => ({ range: `'${tab.title}'!A1`, values: tab.values })),
      },
    });
    const status = { spreadsheetId, spreadsheetUrl, lastCopiedAt: now.toISOString(), lastError: null };
    await saveStatus(database, status);
    return status;
  } catch (err) {
    await saveStatus(database, { ...previous, lastAttemptAt: now.toISOString(), lastError: err.message || failed });
    throw err;
  }
}

export function googleSheets(database, { configured, connection, googleAccessToken, googleRequest, serialized }) {
  const allowed = (raw) => Boolean(raw && JSON.parse(raw).scopes?.includes(driveFileScope));
  async function status() {
    const raw = configured ? await connection() : null;
    const saved = await sheetsStatus(database);
    return {
      available: configured,
      connected: allowed(raw),
      needsReconnect: Boolean(raw) && !allowed(raw),
      spreadsheetUrl: saved.spreadsheetUrl || null,
      lastCopiedAt: saved.lastCopiedAt || null,
      lastError: saved.lastError || null,
    };
  }
  const copy = (now = new Date()) => serialized(async () => {
    const raw = configured ? await connection() : null;
    if (!allowed(raw)) return false;
    try {
      const accessToken = await googleAccessToken(raw);
      await copyToGoogleSheet({ database, accessToken, googleRequest, now });
      return true;
    } catch (err) {
      const previous = await sheetsStatus(database);
      if (previous.lastAttemptAt !== now.toISOString())
        await saveStatus(database, { ...previous, lastAttemptAt: now.toISOString(), lastError: err.message || failed });
      return false;
    }
  });
  return { status, copy };
}
