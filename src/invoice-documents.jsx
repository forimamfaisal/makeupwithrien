import React, { useState } from "react";
import { t } from "./i18n.jsx";
import { Download } from "./icons.jsx";
import { Field, money } from "./ui-shared.jsx";

export function useInvoiceDownload(data) {
  const [busy, setBusy] = useState("");
  const [error, report] = useState("");
  async function download(doc = { title:"Invoice", ref:data.invoice.id }) {
    if (busy) return;
    setBusy(doc.ref);
    report("");
    try {
      const { downloadInvoice } = await import("./invoice-pdf.js");
      await downloadInvoice(data.invoice, data.settings, data.today, doc);
    } catch {
      report(t("PDF unavailable. Try again or use Print / save as PDF."));
    } finally {
      setBusy("");
    }
  }
  return { busy, error, download };
}

export function InvoiceDocuments({ invoice, settings, receipts = [], today, studio = false }) {
  const { busy, error, download } = useInvoiceDownload({invoice, settings, today});
  const [language, setLanguage] = useState(studio ? "en" : undefined);
  const [signature, setSignature] = useState(null);
  const [signatureError, report] = useState("");
  async function chooseSignature(e) {
    const file = e.target.files[0];
    setSignature(null);
    report("");
    if (!file) return;
    if (file.type !== "image/png" || file.size > 500000) return report("Choose a PNG under 500 KB.");
    const field = e.target;
    try {
      const image = await createImageBitmap(file);
      image.close();
      const bytes = await file.arrayBuffer();
      if (field.files[0] === file) setSignature(bytes);
    } catch { report("Choose a readable PNG signature."); }
  }
  const documents = [{ title:"Invoice", ref:invoice.id }];
  // Older invoices may include a payment from before the ledger was introduced.
  let received = invoice.paid - receipts.reduce((sum, payment) => sum + payment.amount, 0);
  for (const payment of receipts) {
    received += payment.amount;
    const title = received === invoice.amount ? "Final receipt" :
      invoice.payment_mode === "full" || invoice.collaboration || received > Math.ceil(invoice.amount / 2)
        ? "Payment receipt" : "Deposit receipt";
    documents.push({ title, ref:payment.receipt, payment, received });
  }
  if (["confirmed", "completed"].includes(invoice.booking_status) && !invoice.cancelled_at)
    documents.push({ title:"Booking confirmation", ref:`BK-${invoice.id}`, confirmation:true });
  return <section className="bill-documents panel padded no-print">
    <h2>{t("Documents")}</h2>
    {studio && invoice.collaboration && <Field label="PDF language">
      <select value={language} onChange={e => setLanguage(e.target.value)}>
        <option value="en">English</option>
        <option value="id">Bahasa Indonesia</option>
      </select>
    </Field>}
    {studio && invoice.collaboration?.signer && !invoice.cancelled_at && <>
      <Field label="Signature (optional PNG)" type="file" accept="image/png" onChange={chooseSignature} />
      <p className="field-hint">{signature ? `Signing downloads as ${invoice.collaboration.signer}.` : "For these downloads only. The image stays on this device."}</p>
      {signatureError && <p role="alert">{signatureError}</p>}
    </>}
    {documents.map(doc => <button key={doc.ref} type="button" disabled={Boolean(busy || signatureError)} onClick={() => download({ ...doc, language, signature })}>
      <strong>{t(doc.title)}<small>{doc.ref}{doc.payment && ` · ${doc.payment.date} · ${money(doc.payment.amount, settings.currency)}`}</small></strong>
      {busy === doc.ref ? t("Preparing PDF...") : "PDF"} <Download size={17} aria-hidden="true" />
    </button>)}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
