import express from "express";
import { randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";
import { todayAtStudio } from "../shared/studio-time.js";

export function isCanvasWebP(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.toString("ascii", 8, 12) !== "WEBP") return false;
  // Chrome may include a colour profile. Keep it, but reject animation and metadata chunks.
  let offset = 12;
  if (bytes.toString("ascii", offset, offset + 4) === "VP8X") {
    if (bytes.length < 38 || bytes.readUInt32LE(16) !== 10 || bytes[20] !== 32 ||
        bytes.toString("ascii",30,34) !== "ICCP") return false;
    const length = bytes.readUInt32LE(34);
    offset = 38 + length + length % 2;
  }
  if (offset + 18 > bytes.length || bytes.toString("ascii",offset,offset+4) !== "VP8 ") return false;
  const length = bytes.readUInt32LE(offset+4);
  return offset + 8 + length + length % 2 === bytes.length &&
    bytes.readUIntLE(offset+11,3) === 0x2a019d && bytes.readUInt16LE(offset+14) <= 2048 && bytes.readUInt16LE(offset+16) <= 2048;
}

export function studioTools(app, { db, auth, photos, error, validDate, string, settings }) {
  function owner(req, res, next) {
    if (res.locals.studioSession.is_tester) throw error(403, "Only the owner can manage private Studio records.");
    next();
  }
  function check(condition, message = "Check the Studio fields and try again.") {
    if (!condition) throw error(400, message);
  }
  const text = (value, max = 200) => string(value ?? "", "text value", max, false);
  const title = (value) => string(value, "name", 150);
  function number(n, max) {
    check(Number.isSafeInteger(n) && n >= 0 && n <= max);
    return n;
  }
  function list(value, max, parse) {
    check(Array.isArray(value) && value.length <= max);
    return value.map(item => {
      check(item && typeof item === "object" && !Array.isArray(item));
      return parse(item);
    });
  }
  function ids(values) {
    check(Array.isArray(values) && values.length <= 1000 && new Set(values).size === values.length);
    return values.map(title);
  }
  function date(value) {
    check(!value || validDate(value));
    return value || "";
  }
  function validate(name, value) {
    check(value && typeof value === "object");
    if (name === "guides") return list(value,100,g => ({
      id:title(g.id), idText:text(g.idText,2000), enText:text(g.enText,2000),
    }));
    if (name === "brands" || name === "issuer") return list(value,name === "issuer" ? 1 : 250,item => {
      const npwp = text(item.npwp,24).replace(/[ .-]/g,"");
      check(!npwp || /^\d{15,16}$/.test(npwp),"Enter 15 or 16 NPWP digits.");
      const email = text(item.email);
      check(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Check the billing email.");
      return {
        id:title(item.id), name:string(item.name,"legal name",100), address:text(item.address,300),
        phone:text(item.phone,40), email, npwp, brand:text(item.brand,100), contact:text(item.contact,100),
        finance:text(item.finance,100), paymentTerms:text(item.paymentTerms,600),
        signer:text(item.signer,100), role:text(item.role,80), city:text(item.city,80),
      };
    });
    if (name === "clients") {
      const links = new Set();
      return list(value, 1000, c => {
        const bookings = ids(c.bookings);
        for (const id of bookings) {
          check(!links.has(id), "A booking cannot belong to two profiles.");
          links.add(id);
        }
        const references = ids(c.references);
        check(c.consent === true || (!c.sensitivities && !references.length), "Confirm consent for sensitive details and reference photos.");
        return { id: title(c.id), name: title(c.name), phone: text(c.phone, 40), email: text(c.email, 254),
          preferences: text(c.preferences, 1500), shade: text(c.shade), notes: text(c.notes, 3000),
          consent: c.consent === true, sensitivities: text(c.sensitivities, 1000), bookings, references };
      });
    }
    if (name === "kit") return list(value, 1000, item => ({
      id: title(item.id), name: title(item.name), quantity: number(item.quantity, 100000),
      minimum: number(item.minimum, 100000), price: number(item.price, 1e9),
      opened: date(item.opened), expires: date(item.expires), shopping: item.shopping === true,
      packing: item.packing === true, packed: item.packed === true,
    }));
    if (name === "templates") {
      return Object.fromEntries(Object.entries(value).map(([key, template]) => {
        check(/^(id|en)-(confirmation|deposit|balance|tomorrow|prep|thanks|review)$/.test(key));
        return [key, string(template, "message", 2000)];
      }));
    }
    if (name === "planner") return {
      preparation: number(value.preparation, 360), travel: number(value.travel, 720),
      hidden: ids(value.hidden), greeting: text(value.greeting, 60),
    };
    if (name === "gallery") {
      const items = list(value, 60, p => {
        check(p.consent === true, "Confirm publication consent for each portrait.");
        return { id: title(p.id), before: text(p.before), alt: string(p.alt, "photo description", 240),
          service: number(p.service, 1e9), hero: p.hero === true, consent: true };
      });
      check(items.filter(item => item.hero).length <= 1);
      return items;
    }
    throw error(404, "Studio document not found.");
  }

  const conflict = () => error(409, "These records changed. Reload Studio before saving again.");
  const records = "/api/studio/invoices/:id";
  app.get(records, auth, owner, async (req,res) => {
    const { id } = req.params;
    const invoice = await db.prepare("SELECT booking_id FROM invoices WHERE id=? AND deleted_at IS NULL").get(id);
    if (!invoice) throw error(404,"Invoice not found.");
    const activity = await db.prepare(`SELECT id,event,detail,created_at FROM studio_activity
      WHERE invoice_id=? OR booking_id=? ORDER BY id DESC`).all(id,invoice.booking_id);
    const files = await db.prepare(`SELECT id,kind,created_at FROM invoice_files WHERE invoice_id=?
      ORDER BY rowid DESC`).all(id);
    res.json({ activity:activity.map(row => ({ ...row, detail:JSON.parse(row.detail) })), files });
  });
  app.post(records+"/files", auth, owner, express.raw({ type:"application/pdf", limit:"1500kb" }), async (req,res) => {
    const file = req.body;
    const kind = req.get("Document-Kind");
    check(["Invoice","Receipt","Contract","PO","BAST","Faktur Pajak","Bukti Potong"].includes(kind),"Choose a document type.");
    check(Buffer.isBuffer(file) && file.toString("ascii",0,5) === "%PDF-" && file.slice(-1024).includes("%%EOF"),
      "Choose a PDF up to 1.5 MB.");
    const result = await db.prepare(`INSERT INTO invoice_files(id,invoice_id,kind,content)
      SELECT ?,id,?,? FROM invoices WHERE id=? AND deleted_at IS NULL
      AND (SELECT count(*) FROM invoice_files WHERE invoice_id=invoices.id)<30`)
      .run(randomBytes(16).toString("hex"),kind,new Uint8Array(file),req.params.id);
    if (!result.meta.changes) throw error(409,"Check the invoice and its 30-file limit.");
    res.status(201).json({ok:true});
  });
  app.get(records+"/files/:file", auth, owner, async (req,res) => {
    const file = await db.prepare(`SELECT kind,content FROM invoice_files f JOIN invoices i ON i.id=f.invoice_id
      WHERE f.id=? AND f.invoice_id=? AND i.deleted_at IS NULL`).get(req.params.file,req.params.id);
    if (!file) throw error(404,"Document not found.");
    res.attachment(`${file.kind}-${req.params.file}.pdf`).send(Buffer.from(file.content));
  });
  app.post(records+"/refunds", auth, owner, async (req,res) => {
    const { date, amount, reason, expectedRefunded } = req.body ?? {};
    check(validDate(date) && date <= todayAtStudio((await settings()).timezone),"Choose a refund date no later than today.");
    check(number(amount,1e9)>0,"Enter the amount returned.");
    const result = await db.prepare(`INSERT INTO invoice_refunds(id,invoice_id,date,amount,reason)
      SELECT ?,i.id,?,?,? FROM invoices i LEFT JOIN bookings b ON i.booking_id=b.id
      WHERE i.id=? AND i.deleted_at IS NULL AND (i.amount=i.paid OR b.status='cancelled')
      AND (SELECT coalesce(sum(amount),0) FROM invoice_refunds WHERE invoice_id=i.id)=?
      AND ?+?<=min(i.paid,(SELECT coalesce(sum(amount),0) FROM payments
        WHERE invoice_id=i.id AND voided_at IS NULL AND date<=?))`)
      .run(randomBytes(16).toString("hex"),date,amount,string(reason,"refund reason",200),req.params.id,
        number(expectedRefunded,1e9),amount,expectedRefunded,date);
    if (!result.meta.changes) throw error(409,"Check the payment dates and remaining refundable amount. Refresh before retrying.");
    res.status(201).json({ok:true});
  });
  app.put("/api/studio/tools/:name", auth, owner, async (req, res) => {
    const { name } = req.params;
    const { revision, value } = req.body ?? {};
    const data = validate(name, value);
    if (Array.isArray(data)) ids(data.map(item => item.id));
    number(revision, 1e9);
    const refs = name === "clients" ? data.flatMap(c => c.references) :
      name === "gallery" ? data.flatMap(p => [p.id, p.before].filter(Boolean)) : [];
    // Keep references and public images in separate namespaces, even when clients submit IDs directly.
    const result = await db.prepare(`INSERT INTO studio_documents(name,revision,content)
      SELECT ?,?,? WHERE COALESCE((SELECT revision FROM studio_documents WHERE name=?),0)=?
      AND NOT EXISTS (SELECT 1 FROM json_each(?) r WHERE NOT EXISTS (
        SELECT 1 FROM studio_photos WHERE id=r.value AND purpose=?))
      ON CONFLICT(name) DO UPDATE SET content=excluded.content,revision=excluded.revision`)
      .run(name, revision + 1, JSON.stringify(data), name, revision, JSON.stringify(refs),
        name === "clients" ? "reference" : "portfolio");
    if (!result.meta.changes) throw conflict();
    res.json({ revision: revision + 1 });
  });
  app.post("/api/studio/publish", auth, owner, async (req, res) => {
    const result = await db.prepare(`INSERT INTO studio_documents(name,revision,content)
      SELECT 'published',revision,content FROM studio_documents WHERE name='gallery' AND revision=?
      ON CONFLICT(name) DO UPDATE SET content=excluded.content,revision=excluded.revision`)
      .run(number(req.body?.revision, 1e9));
    if (!result.meta.changes) throw conflict();
    res.json({ ok: true });
  });
  app.post("/api/studio/photos/:purpose", auth, owner, express.raw({ type: "image/webp", limit: "900kb" }), async (req, res) => {
    const { purpose } = req.params;
    check(["reference", "portfolio"].includes(purpose));
    const bytes = req.body;
    check(isCanvasWebP(bytes), "Choose a still photo and try again.");
    const id = randomBytes(16).toString("hex");
    if (photos) await photos.put(id, bytes);
    try {
      await db.prepare("INSERT INTO studio_photos(id,purpose,image) VALUES (?,?,?)")
        .run(id, purpose, photos ? null : new Uint8Array(bytes));
    } catch (e) {
      if (photos) await photos.delete(id);
      throw e;
    }
    res.status(201).json({ id });
  });
  async function sendPhoto(req, res, published) {
    const row = await db.prepare(`SELECT image FROM studio_photos WHERE id=? ${published ? `AND purpose='portfolio'
      AND EXISTS (SELECT 1 FROM studio_documents d,json_each(d.content) p WHERE d.name='published'
        AND studio_photos.id IN (json_extract(p.value,'$.id'),json_extract(p.value,'$.before')))` : ""}`).get(req.params.id);
    if (!row) throw error(404, "Photo not found.");
    const image = row.image ?? await (await photos?.get(req.params.id))?.arrayBuffer();
    if (!image) throw error(503, "Photo storage is unavailable.");
    res.type("image/webp").send(Buffer.from(image));
  }
  app.get("/api/studio/photos/:id", auth, owner, (req, res) => sendPhoto(req, res, false));
  app.get("/api/portfolio/:id", (req, res) => sendPhoto(req, res, true));
  app.delete("/api/studio/photos/:id", auth, owner, async (req, res) => {
    const { id } = req.params;
    const row = await db.prepare(`DELETE FROM studio_photos WHERE id=? AND NOT EXISTS (
        SELECT 1 FROM studio_documents WHERE name IN ('gallery','clients','published') AND instr(content,?)>0)
        RETURNING image IS NULL AS external`).get(id, id);
    if (!row) throw error(409, "Remove this photo from saved profiles, drafts and the published gallery first.");
    if (row.external) await photos.delete(id);
    res.json({ ok: true });
  });
}
