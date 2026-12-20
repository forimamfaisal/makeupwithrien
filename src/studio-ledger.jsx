import React, { useEffect, useState } from "react";
import { api, Button, Field, MoneyField, money } from "./ui-shared.jsx";
import { InvoicePaper } from "./invoice-paper.jsx";
import { todayAtStudio } from "../shared/studio-time.js";
import { feeSubtotal } from "../shared/invoice-withholding.js";

export default function StudioLedger({ invoice, settings, refunds, expenses, action }) {
  const [records, setRecords] = useState(null);
  const [error, report] = useState("");
  const [busy, wait] = useState(false);
  const [amount, change] = useState("");
  const path = `/studio/invoices/${invoice.id}`;
  const today = todayAtStudio(settings.timezone);
  const cash = value => money(value,settings.currency);
  const refunded = refunds.reduce((sum,row) => sum+row.amount,0);
  const remaining = invoice.paid-refunded;
  const costs = expenses.reduce((sum,row)=>sum+row.amount,0);
  const fees = invoice.collaboration ? feeSubtotal(invoice.collaboration) : invoice.amount;
  useEffect(() => {
    const controller = new AbortController();
    api(path,undefined,"GET",controller.signal).then(data => {
      if (!controller.signal.aborted) setRecords(data);
    }).catch(e => {
      if (!controller.signal.aborted) report(e.message);
    });
    return () => controller.abort();
  },[path,invoice]);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    wait(true);
    report("");
    try {
      if (fields.has("file")) {
        const file = fields.get("file");
        if (file.size > 1500*1024) throw new Error("Choose a PDF up to 1.5 MB.");
        const result = await fetch(`/api${path}/files`, { method:"POST",body:file,
          headers:{ "Content-Type":"application/pdf", "Document-Kind":fields.get("kind") } });
        if (!result.ok) throw new Error((await result.json()).error || "Upload failed.");
        setRecords(await api(path));
      } else {
        if (!await action(`${path}/refunds`, { amount:Number(amount), date:fields.get("date"),
          reason:fields.get("reason"), expectedRefunded:refunded }, "POST","Refund recorded",report)) return;
        change("");
      }
      form.reset();
    } catch (e) { report(e.message); }
    finally { wait(false); }
  }
  return <section className="panel padded desk">
    <h2>Private records</h2>
    {expenses.length > 0 && <details>
      <summary>Job expenses: {cash(costs)}</summary>
      {expenses.map(row=><p key={row.id}>{row.date} · {row.description} · {cash(row.amount)}</p>)}
      {!invoice.cancelled_at && invoice.booking_status !== "cancelled" &&
        <p>Billed margin before taxes and refunds: {cash(fees-costs)}. Based on fees billed, not cash received.</p>}
      <p>Cash after refunds and costs: {cash(remaining-costs)}</p>
    </details>}
    {refunded > 0 && <strong>Refunded {cash(refunded)} · Retained {cash(remaining)}</strong>}
    {remaining > 0 && (invoice.paid === invoice.amount || invoice.booking_status === "cancelled") && <details>
      <summary>Record a refund</summary>
      <form onSubmit={submit} className="desk-form">
        <p>Record money already returned, up to {cash(remaining)}. This does not send money or change the original receipt. Payments lock after a refund.</p>
        <MoneyField label="Amount returned" currency={settings.currency} required value={amount} onChange={e => change(e.target.value)} />
        <Field label="Refund date" type="date" name="date" max={today} defaultValue={today} required />
        <Field label="Reason and bank reference" name="reason" maxLength={200} required />
        <label className="desk-check"><input type="checkbox" required />I verified the outgoing transfer.</label>
        <Button type="submit" disabled={busy || Number(amount)>remaining}>Save refund record</Button>
      </form>
    </details>}
    <details>
      <summary>PDF archive ({records?.files.length ?? 0})</summary>
      <form className="desk-form" onSubmit={submit}>
        <p>Only the owner can download these files. Archiving a PDF prevents deletion of the invoice and its booking.</p>
        <Field label="Document type"><select name="kind">
          {["Invoice","Receipt","Contract","PO","BAST","Faktur Pajak","Bukti Potong"].map(name => <option key={name}>{name}</option>)}
        </select></Field>
        <Field label="PDF up to 1.5 MB" name="file" type="file" accept="application/pdf" required />
        <Button type="submit" disabled={busy}>Archive PDF</Button>
      </form>
      {records?.files.map(file => <a className="desk-link" key={file.id} href={`/api${path}/files/${file.id}`} download>
        {file.kind} · {file.created_at} UTC · Download
      </a>)}
    </details>
    <details>
      <summary>Activity &amp; revisions</summary>
      {records?.activity.length === 0 && <p>History starts with the next change.</p>}
      {records?.activity.map(({ id,event,detail,created_at }) => <article key={id} className="desk-line">
        <strong>{event}</strong><small>{created_at} UTC</small>
        {detail && <p>{[detail.status,detail.date,detail.time,detail.amount != null && cash(detail.amount),
          detail.price != null && `Fee ${cash(detail.price)}`,detail.transport != null && `Transport ${cash(detail.transport)}`,
          detail.reason,detail.exception].filter(Boolean).join(" · ")}</p>}
        {event === "Previous invoice" && <details><summary>View previous billing details</summary>
          <InvoicePaper invoice={detail} settings={settings} today={detail.date} preview />
        </details>}
      </article>)}
    </details>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
