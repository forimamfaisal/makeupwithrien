import React, { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { bookingMessage, localize } from "./i18n.jsx";
import { money, dateLabel, timezoneLabel, whatsapp, validWhatsApp, messageText, Logo, Badge } from "./ui-shared.jsx";

export const invoiceCancellationNotice = "This booking is cancelled or expired. Please do not make a payment for this invoice.";

export function InvoicePaper({ invoice: i, settings: s, payments = [], onVoid, standalone = false }) {
  const [copyState, setCopyState] = useState("Copy payment details");
  const [copyStatus, setCopyStatus] = useState("");
  const cancelled = i.booking_status === "cancelled";
  const Title = standalone ? "h1" : "span";
  const SectionHeading = standalone ? "h2" : "h3";
  return localize(
    <article className="invoice-paper">
      <div className="invoice-paper-top">
        <Logo name={s.businessName} />
        <Title className="invoice-kind">
          Invoice<strong>{i.id}</strong>
        </Title>
      </div>
      <div className="invoice-address">
        <div>
          <span className="invoice-meta-label">Billed to</span>
          <SectionHeading className="invoice-client">{i.client}</SectionHeading>
          <Badge
            status={
              cancelled ? "cancelled" : i.paid === i.amount ? "paid" : i.paid > 0 ? "part-paid" : "unpaid"
            }
          />
          {i.appointment_date && (
            <p>
              Appointment: {dateLabel(i.appointment_date, { year: "numeric" })}{" "}
              · {i.appointment_time}{" "}
              {timezoneLabel(s.timezone)}
            </p>
          )}
        </div>
        <div>
          <p>Issued {dateLabel(i.date, { year: "numeric" })}</p>
          {!cancelled && <p>Due {dateLabel(i.due, { year: "numeric" })}</p>}
        </div>
      </div>
      <div className="invoice-item-head">
        <span>Description</span>
        <span>Amount</span>
      </div>
      <div className="invoice-item">
        <p>{i.description}</p>
        <strong>{money(i.amount, s.currency)}</strong>
      </div>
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
      {cancelled && <p className="small-copy invoice-cancelled-notice">{invoiceCancellationNotice}</p>}
      {i.booking_status === "pending" && <p className="small-copy invoice-pending-notice">{bookingMessage("bookingConfirmation")}</p>}
      {!cancelled && i.bank_details && (
        <div className="bank-details">
          <span className="invoice-meta-label">Payment details</span>
          <p>{i.bank_details}</p>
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
            After transferring, send your receipt with invoice {i.id} to the
            studio. Payments are checked and recorded manually; the balance
            updates after the studio records your payment.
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
      {!!payments.length && (
        <div className="payment-history">
          <SectionHeading className="invoice-history-title">Payment history</SectionHeading>
          {payments.map((p, index) => (
            <div key={p.id || index}>
              <p>
                <span>
                  {dateLabel(p.date, { year: "numeric" })}
                  {p.voided_at ? " · Corrected / voided" : ""}
                </span>
                <strong>{money(p.amount, s.currency)}</strong>
                {onVoid && !p.voided_at && (
                  <button
                    type="button"
                    className="text-button no-print"
                    onClick={() => onVoid(p)}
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
        </div>
      )}
      <div className="invoice-thanks">
        Thank you for choosing {s.businessName}.<br />
        <small>{s.email || s.phone || s.location}</small>
      </div>
    </article>,
  );
}
