// Creates isolated synthetic fixtures. Never point DATA_DIR at a real studio.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { addDays } from "../shared/studio-time.js";

if (!process.env.DATA_DIR || !process.env.ATELIER_TESTER_PASSWORD)
  throw new Error(
    "Set DATA_DIR to an empty test directory and bind ATELIER_TESTER_PASSWORD from the saved Bot secret.",
  );
const dir = resolve(process.env.DATA_DIR);
if (!dir.toLowerCase().includes("test") && !dir.toLowerCase().includes("demo"))
  throw new Error(
    "DATA_DIR must contain test or demo to prevent seeding a real studio.",
  );
mkdirSync(dir, { recursive: true });
if (readdirSync(dir).length)
  throw new Error(
    "Refusing to modify a nonempty data directory. Use a new empty test DATA_DIR.",
  );
const salt = randomBytes(16).toString("hex");
writeFileSync(
  join(dir, "tester-access.json"),
  JSON.stringify({
    salt,
    hash: scryptSync(process.env.ATELIER_TESTER_PASSWORD, salt, 64).toString(
      "hex",
    ),
    expires: Date.now() + 8 * 3600000,
  }),
  { mode: 0o600 },
);
const port = 3198,
  base = `http://127.0.0.1:${port}/api`;
const child = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, PORT: String(port), DATA_DIR: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let cookie;
try {
  await new Promise((done, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Server did not start")),
      10000,
    );
    child.stdout.on("data", (b) => {
      if (b.toString().includes("serving")) {
        clearTimeout(timer);
        done();
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("Seed server exited: " + code));
    });
  });
  async function call(path, body, method = "POST") {
    const res = await fetch(base + path, {
      method: body === undefined ? "GET" : method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.headers.get("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data;
  }
  await call("/tester-login", {
    password: process.env.ATELIER_TESTER_PASSWORD,
  });
  const studio = await call("/studio");
  if (
    studio.bookings.length ||
    studio.invoices.length ||
    studio.expenses.length
  )
    throw new Error(
      "Refusing to seed a nonempty studio. Use a new empty test DATA_DIR.",
    );
  await call(
    "/settings",
    {
      ...studio.settings,
      phone: "+620000000000",
      bankDetails:
        "TEST BANK — NOT FOR PAYMENT\nAccount 0000000000\nTEST STUDIO",
      bookingNote:
        "TEST COPY — synthetic services and data. Do not contact clients or send real payments.",
    },
    "PUT",
  );
  const add = (n) => {
    const d = new Date(studio.today + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const names = [
    "TEST Aisha Bridal",
    "TEST Maya Returning",
    "TEST Nabila Occasion",
  ];
  const ids = [];
  for (let index = 0; index < names.length; index++) {
    let date = add(index + 2);
    if (new Date(date).getUTCDay() === 0) date = add(index + 3);
    const service = studio.services[index === 0 ? 1 : 0];
    const available = await call(
      `/availability?service=${service.id}&date=${date}`,
    );
    const booking = await call("/bookings", {
      service_id: service.id,
      quoted_price: service.price,
      name: names[index],
      phone: "+620000000000",
      email: "test@example.com",
      date,
      time: available.slots[0],
      notes: "SYNTHETIC TEST DATA — do not contact this client.",
    });
    ids.push(booking.id);
    if (index < 2)
      await call("/bookings/" + booking.id, { status: "confirmed" }, "PATCH");
  }
  const latest = await call("/studio"),
    b = latest.bookings.find((x) => x.id === ids[0]);
  const balanceDue = addDays(b.date, -7);
  const invoice = await call("/invoices", {
    booking_id: b.id,
    client: b.name,
    email: "test@example.com",
    phone: "+620000000000",
    description:
      "TEST Bridal makeup — one session\nTrial consultation included",
    amount: b.price,
    paid: 500000,
    date: studio.today,
    due: balanceDue < studio.today ? studio.today : balanceDue,
  });
  await call("/expenses", {
    category: "Products",
    description: "TEST Foundation restock",
    amount: 150000,
    date: studio.today,
  });
  await call("/expenses", {
    category: "Transport",
    description: "TEST Transport to client",
    amount: 50000,
    date: studio.today,
  });
  const result = await call("/studio"),
    record = result.invoices.find((i) => i.id === invoice.id);
  // This predictable link is for synthetic fixtures only, never real invoices.
  record.token = "demo-atelier-bridal-invoice";
  const db = new DatabaseSync(join(dir, "studio.sqlite"));
  db.prepare("UPDATE invoices SET token=? WHERE id=?").run(
    record.token,
    record.id,
  );
  db.close();
  writeFileSync(
    join(dir, "test-links.json"),
    JSON.stringify(
      {
        studio: "/studio?tester=1",
        invoice: "/invoice/" + record.token,
        bookings: ids,
      },
      null,
      2,
    ),
  );
  console.log(
    "Seeded three TEST bookings, one TEST invoice with a deposit, and two TEST expenses.",
  );
  console.log("Test invoice path: /invoice/" + record.token);
  console.log(
    "Studio path: /studio?tester=1. Use the saved ATELIER_TESTER_PASSWORD secret. Owner setup remains untouched.",
  );
} finally {
  child.kill("SIGTERM");
  if (child.exitCode === null) await once(child, "exit");
}
