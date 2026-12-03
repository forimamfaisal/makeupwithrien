import React, { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { bookingMessage, localize } from "./i18n.jsx";
import { money, dateLabel, timezoneLabel, whatsapp, validWhatsApp, messageText, Logo, Badge } from "./ui-shared.jsx";

export const invoiceCancellationNotice = "This booking is cancelled or expired. Please do not make a payment for this invoice.";

export function InvoicePaper({ invoice: i, settings: s, payments = [], standalone = false }) {
  const [copyState, setCopyState] = useState("Copy payment details");
  const [copyStatus, setCopyStatus] = useState("");
  const cancelled = i.booking_status === "cancelled";
  const Title = standalone ? "h1" : "span";
  const SectionHeading = standalone ? "h2" : "h3";
  return localize(
    <article className="invoice-paper">
      <div className="invoice-paper-top">
        <Logo name={s.businessName} />
        <div className="invoice-identity">
          <Title className="invoice-kind">Invoice <strong>{i.id}</strong></Title>
          <Badge
            status={
              cancelled ? "cancelled" : i.paid === i.amount ? "paid" : i.paid > 0 ? "part-paid" : "unpaid"
            }
          />
        </div>
      </div>
      <div className="invoice-address">
        <div>
          <SectionHeading className="invoice-meta-label">Billed to</SectionHeading>
          <p className="invoice-client">{i.client}</p>
        </div>
        {i.appointment_date && (
          <div>
            <SectionHeading className="invoice-meta-label">Appointment</SectionHeading>
            <p>{dateLabel(i.appointment_date, { year: "numeric" })}</p>
            <p>{i.appointment_time} {timezoneLabel(s.timezone)}</p>
            {i.appointment_address && <p>{i.appointment_address}</p>}
          </div>
        )}
        <div className="invoice-dates">
          <p>Issued {dateLabel(i.date, { year: "numeric" })}</p>
          {!cancelled && <p>Due {dateLabel(i.due, { year: "numeric" })}</p>}
        </div>
      </div>
      {cancelled && <p className="small-copy invoice-cancelled-notice">{invoiceCancellationNotice}</p>}
      <table className="invoice-items">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr className="invoice-item">
            <td>{i.description}</td>
            <td><strong>{money(i.amount - (i.transport_fee ?? 0), s.currency)}</strong></td>
          </tr>
          {i.transport_fee > 0 && <tr className="invoice-item">
            <td>Transport fee</td>
            <td><strong>{money(i.transport_fee, s.currency)}</strong></td>
          </tr>}
        </tbody>
      </table>
      <div className="invoice-calculation">
        <p>
          <span>Total</span>
          <strong>{money(i.amount, s.currency)}</strong>
        </p>
        <p>
          <span>Payment received</span>
          <span>{money(i.paid, s.currency)}</span>
        </p>
        {!cancelled && (
          <p className="balance">
            <span>Balance due</span>
            <strong>{money(i.amount - i.paid, s.currency)}</strong>
          </p>
        )}
      </div>
      {i.booking_status === "pending" && <p className="small-copy invoice-pending-notice">{bookingMessage("bookingConfirmation")}</p>}
      {!cancelled && i.bank_details && (
        <div className="bank-details">
          <SectionHeading className="invoice-history-title">Payment details</SectionHeading>
          <p className="invoice-bank-account">{i.bank_details}</p>
          <button
            className="text-button no-print"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(i.bank_details);
                setCopyState("Payment details copied");
                setCopyStatus("Payment details copied");
              } catch {
                setCopyState("Select the payment details above to copy");
                setCopyStatus("Select the payment details above to copy");
              }
            }}
          >
            <Copy size={15} aria-hidden="true" /> {copyState}
          </button>
          <span className="sr-only" role="status">{copyStatus}</span>
          <p className="small-copy">
            {messageText("After transferring, send your receipt with invoice {id} to the studio. Payments are checked and recorded manually; the balance updates after the studio records your payment.", { id: i.id })}
          </p>
          {validWhatsApp(s.phone) && (
            <a
              className="button secondary small no-print"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(messageText("Hi {studio}, I would like to send a transfer receipt for invoice {ref}. Please check and confirm my payment.", { studio: s.businessName, ref: i.id }))}`}
            >
              <MessageCircle size={15} aria-hidden="true" /> Contact studio about payment
            </a>
          )}
        </div>
      )}
      <InvoicePaymentHistory payments={payments} currency={s.currency} heading={SectionHeading} />
      <div className="invoice-thanks">
        {messageText("Thank you for choosing {businessName}.", { businessName: s.businessName })}<br />
        <small>{s.email || s.phone || s.location}</small>
      </div>
    </article>,
  );
}

export function InvoicePaymentHistory({ payments, currency, onVoid, heading: SectionHeading = "h2" }) {
  if (!payments.length) return null;
  return localize(
        <div className="payment-history">
          <SectionHeading className="invoice-history-title">Payment history</SectionHeading>
          {payments.map((p, index) => (
            <div key={p.id || index}>
              <p>
                <span>
                  {dateLabel(p.date, { year: "numeric" })}
                  {p.voided_at ? " · Corrected / voided" : ""}
                </span>
                <strong>{money(p.amount, currency)}</strong>
                {onVoid && !p.voided_at && (
                  <button
                    type="button"
                    className="text-button no-print"
                    onClick={(event) => onVoid(p, event.currentTarget)}
                  >
                    Correct entry
                  </button>
                )}
              </p>
              {p.voided_at && (
                <p className="muted small-copy">{p.void_reason}</p>
              )}
            </div>
          ))}
        </div>,
  );
}
