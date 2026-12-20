import express from "express";
import { Buffer } from "node:buffer";
import { randomBytes } from "node:crypto";
import { todayAtStudio } from "../shared/studio-time.js";
import { isCanvasWebP } from "./studio-tools.js";

export function invoiceProofs(app, { db, auth, limit, error, validDate, settings, amount }) {
  app.post("/api/invoice/:token/proof", limit, express.raw({ type: "image/webp", limit: "900kb" }), async (req, res) => {
    if (!isCanvasWebP(req.body)) throw error(400, "Choose a still image.");
    const date = req.get("Payment-Date");
    const value = amount(Number(req.get("Payment-Amount")));
    if (!validDate(date) || date > todayAtStudio((await settings()).timezone))
      throw error(400, "Check the transfer date.");
    const result = await db.prepare(`
      INSERT INTO invoice_proofs(invoice_id,id,image,reported_amount,reported_date,previous_paid,previous_total)
      SELECT id,?,?,?,?,paid,amount FROM invoices
      WHERE token=? AND deleted_at IS NULL AND cancelled_at IS NULL AND amount-paid>=?
        AND paid=? AND amount=? AND NOT EXISTS
          (SELECT 1 FROM bookings WHERE id=invoices.booking_id AND status='cancelled')
      ON CONFLICT(invoice_id) DO NOTHING
    `).run(randomBytes(12).toString("hex"), new Uint8Array(req.body), value, date, req.params.token, value,
      Number(req.get("Invoice-Paid") ?? -1), Number(req.get("Invoice-Total") ?? -1));
    if (!result.meta.changes) throw error(409, "Refresh the invoice before uploading again.");
    res.status(201).json({ pending: true });
  });
  function owner(req, res, next) {
    if (res.locals.studioSession.is_tester) throw error(403, "Only the owner can review a transfer.");
    next();
  }
  app.get("/api/invoices/:id/proof/:proof", auth, owner, async (req, res) => {
    const row = await db.prepare("SELECT image FROM invoice_proofs WHERE invoice_id=? AND id=?")
      .get(req.params.id, req.params.proof);
    if (!row) throw error(404, "Transfer not found.");
    res.type("image/webp").send(Buffer.from(row.image));
  });
  app.delete("/api/invoices/:id/proof/:proof", auth, owner, async (req, res) => {
    const result = await db.prepare("DELETE FROM invoice_proofs WHERE invoice_id=? AND id=?")
      .run(req.params.id, req.params.proof);
    if (!result.meta.changes) throw error(409, "Transfer already reviewed.");
    res.json({ ok: true });
  });
}
