import React, { useEffect, useState } from "react";
import { ArrowRight, Download, ReceiptText } from "./icons.jsx";
import { clientLanguage, clientLanguageQuery, LanguagePicker, localize, t } from "./i18n.jsx";
import { InvoicePaper } from "./invoice-paper.jsx";
import { UploadTransfer } from "./invoice-transfer.jsx";
import { InvoiceDocuments, useInvoiceDownload } from "./invoice-documents.jsx";
import { api, Button, Empty, money } from "./ui-shared.jsx";
import { bookingCalendar } from "../shared/booking-calendar.js";

function AppointmentTools({ data }) {
  const { invoice,appointment,settings } = data;
  const guide = appointment.guide;
  const tips = guide?.[clientLanguage+"Text"] || guide?.idText || guide?.enText;
  function calendar() {
    const event = bookingCalendar([{
      id:invoice.id, name:settings.businessName, service_name:invoice.description,
      date:invoice.appointment_date,time:invoice.appointment_time,duration:appointment.duration,
      address:invoice.appointment_address, status:"confirmed",calendar_sequence:0,
      created_at:invoice.date+" 00:00:00",
    }],settings);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([event],{ type:"text/calendar" }));
    link.download = `${invoice.id}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  }
  return <section className="appointment-tools panel padded no-print">
    <h2>{t("Confirmed appointment")}</h2>
    <section className="button-row">
      <Button secondary onClick={calendar}>{t("Save to calendar")}</Button>
      {invoice.appointment_address && <a className="button secondary" target="_blank" rel="noreferrer"
        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(invoice.appointment_address)}`}>{t("Open Maps")}</a>}
    </section>
    <p className="small-copy">{t("Calendar copies do not update when the appointment changes.")}</p>
    {tips && <details><summary>{t("Preparation guide")}</summary><p className="invoice-lines">{tips}</p></details>}
  </section>;
}

export default function PublicInvoice({ token }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const pdf = useInvoiceDownload(data);
  useEffect(() => {
    const controller = new AbortController();
    api("/invoice/" + token, undefined, "GET", controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setData(d);
          setError("");
          document.title = `${t("Invoice")} ${d.invoice.id} | ${d.settings.businessName}`;
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [token, attempt]);
  return localize(
    <main className="public-invoice">
      {error ? (
        <div role="alert">
          <Empty
            icon={ReceiptText}
            title="Invoice not found."
            description={error}
            action={
              <div className="button-row">
                <Button
                  type="button"
                  onClick={() => {
                    setError("");
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
                <a className="button secondary" href={`/${clientLanguageQuery}#services`}>
                  Back to services
                </a>
              </div>
            }
          />
        </div>
      ) : !data ? (
        <p className="route-startup" role="status">Opening your invoice…</p>
      ) : (
        <>
          <div className="print-toolbar">
            <LanguagePicker />
            <Button type="button" disabled={Boolean(pdf.busy)} onClick={() => pdf.download()}>
              <Download size={17} aria-hidden="true" /> {pdf.busy ? "Preparing PDF..." : "Download invoice PDF"}
            </Button>
          </div>
          {pdf.error && <p className="error no-print" role="alert">{pdf.error}</p>}
          <InvoicePaper
            standalone
            invoice={data.invoice}
            settings={data.settings}
            payments={data.payments}
            today={data.today}
          />
          {data.refunded > 0 && <p className="bill-upload panel padded">{t("Refund recorded")}: {money(data.refunded,data.settings.currency)}</p>}
          {data.appointment && <AppointmentTools data={data} />}
          <UploadTransfer token={token} data={data} onUploaded={() => {
            setData({ ...data, invoice:{ ...data.invoice, proof_pending:true } });
            setAttempt(n => n + 1);
          }} />
          <InvoiceDocuments invoice={data.invoice} settings={data.settings} receipts={data.receipts} today={data.today} />
          <button type="button" className="text-button no-print" onClick={() => window.print()}>Print / save as PDF</button>
          <p className="muted small-copy no-print">
            Anyone with the link can view this invoice. When printing, turn off headers and footers to keep the link private.
          </p>
          {!data.invoice.collaboration && <div className="public-invoice-actions no-print">
            <a className="button secondary" href={`/${clientLanguageQuery}#services`}>
              Book again / browse services <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>}
        </>
      )}
    </main>,
  );
}
