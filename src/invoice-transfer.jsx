import React, { useState } from "react";
import { invoicePayment } from "../shared/money-alerts.js";
import { Button, Field, money } from "./ui-shared.jsx";
import { t, localize } from "./i18n.jsx";
import { optimize } from "./optimize-image.js";

export function UploadTransfer({ token, data, onUploaded }) {
  const { invoice, today, settings } = data;
  const { now, balance } = invoicePayment(invoice, today);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  if (!now || invoice.proof_pending) return null;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    report("");
    try {
      const body = await optimize(form.get("proof"));
      const result = await fetch(`/api/invoice/${token}/proof`, {
        method: "POST", body, headers: {
          "Payment-Amount": form.get("amount"), "Payment-Date": form.get("date"),
          "Invoice-Paid": String(invoice.paid), "Invoice-Total": String(invoice.amount),
        },
      });
      if (!result.ok) throw new Error();
      onUploaded();
    } catch {
      report(t("Upload failed. Refresh the invoice and check the image, amount and date."));
    } finally {
      setBusy(false);
    }
  }
  return localize(<details className="bill-upload panel padded no-print">
    <summary>Upload proof of transfer</summary>
    <form onSubmit={submit}>
      <p>Only the studio owner can review your image. The balance changes after verification.</p>
      <Field label={`Amount (${settings.currency})`} name="amount" type="number" inputMode="numeric"
        min="1" max={balance} defaultValue={now} required />
      <Field label="Transfer date" type="date" name="date" defaultValue={today} max={today} required />
      <Field label="Transfer image (JPEG, PNG, WebP)" name="proof" type="file" accept="image/jpeg,image/png,image/webp" required />
      {error && <p role="alert" className="error">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Uploading..." : "Submit for review"}</Button>
    </form>
  </details>);
}

export function TransferReview({ invoice, currency, expected, action, onRecorded }) {
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, report] = useState("");
  const proof = invoice.proof;
  if (!proof) return <p>A transfer is awaiting review by the owner.</p>;
  const path = `/invoices/${invoice.id}`;
  async function review(accept) {
    if (busy) return;
    setBusy(true);
    report("");
    const result = accept ? await action(`${path}/payment`, {
      proof_id: proof.id, amount: proof.amount, date: proof.date,
    }, "PATCH", "Payment recorded", report) :
      await action(`${path}/proof/${proof.id}`, {}, "DELETE", "Transfer declined. The client can upload again.", report);
    if (result && accept) onRecorded(result.confirmError || "");
    setBusy(false);
  }
  return <section className="bill-review">
    <h3>Verify transfer</h3>
    <strong>{money(proof.amount, currency)} · {proof.date}</strong>
    {proof.amount !== expected && <p className="studio-warning-note">
      {money(Math.abs(proof.amount-expected),currency)} {proof.amount < expected ? "below" : "above"} the requested {money(expected,currency)}. Verify the actual bank credit before recording.
    </p>}
    <img src={`/api${path}/proof/${proof.id}`} alt="Transfer submitted for review" />
    <p>Review removes the uploaded image. Decline if the amount or date is wrong and ask the client to resubmit.</p>
    <label><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /> I matched this transfer with the bank statement and checked it was not recorded before.</label>
    <Button type="button" disabled={!checked || busy} onClick={() => review(true)}>Verify and record payment</Button>
    <details>
      <summary>Decline transfer</summary>
      <Button type="button" secondary disabled={busy} onClick={() => review(false)}>Remove proof without recording payment</Button>
    </details>
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
