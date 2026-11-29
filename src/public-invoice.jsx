import React, { useEffect, useState } from "react";
import { ArrowRight, Download, ReceiptText } from "lucide-react";
import { clientLanguageQuery, LanguagePicker, localize } from "./i18n.jsx";
import { InvoicePaper } from "./invoice-paper.jsx";
import { api, Button, Empty } from "./ui-shared.jsx";

export default function PublicInvoice({ token }) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    api("/invoice/" + token)
      .then((d) => {
        setData(d);
        document.title = `${d.settings.businessName} - ${d.invoice.id} - ${d.invoice.date}`;
      })
      .catch((e) => setError(e.message));
  }, [token]);
  return localize(
    <main className="public-invoice">
      {error ? (
        <Empty
          icon={ReceiptText}
          title="Invoice not found."
          description={error}
        />
      ) : !data ? (
        <p>Opening your invoice…</p>
      ) : (
        <>
          <div className="print-toolbar">
            <LanguagePicker />
            <span>Your invoice, all in one place.</span>
            <Button onClick={() => window.print()}>
              <Download size={17} /> Print / save as PDF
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
              Book again / browse services <ArrowRight size={16} />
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
