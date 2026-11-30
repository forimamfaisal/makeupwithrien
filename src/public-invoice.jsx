import React, { useEffect, useState } from "react";
import { ArrowRight, Download, ReceiptText } from "lucide-react";
import { clientLanguageQuery, LanguagePicker, localize } from "./i18n.jsx";
import { InvoicePaper } from "./invoice-paper.jsx";
import { api, Button, Empty } from "./ui-shared.jsx";

export default function PublicInvoice({ token }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api("/invoice/" + token, undefined, "GET", controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setData(d);
          setError("");
          document.title = `${d.settings.businessName} - ${d.invoice.id} - ${d.invoice.date}`;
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
            <span>Your invoice, all in one place.</span>
            <Button type="button" onClick={() => window.print()}>
              <Download size={17} aria-hidden="true" /> Print / save as PDF
            </Button>
          </div>
          <InvoicePaper
            standalone
            invoice={data.invoice}
            settings={data.settings}
            payments={data.payments}
          />
          <div className="public-invoice-actions no-print">
            <a className="button secondary" href={`/${clientLanguageQuery}#services`}>
              Book again / browse services <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
          <p className="muted small-copy no-print">
            To save a copy, choose “Save as PDF” in your print options. On a
            phone, use your browser’s print or share menu. Turn off “Headers and
            footers” in print settings to omit the private invoice link from the
            PDF. Anyone with the link can view this invoice.
          </p>
        </>
      )}
    </main>,
  );
}
