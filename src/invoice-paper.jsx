import React, { useState } from "react";
import { Copy, MessageCircle } from "./icons.jsx";
import { bookingMessage, localize } from "./i18n.jsx";
import { money, dateLabel, timezoneLabel, whatsapp, validWhatsApp, messageText, Logo, Badge } from "./ui-shared.jsx";
import { invoicePayment } from "../shared/money-alerts.js";
import { todayAtStudio } from "../shared/studio-time.js";
import { invoiceLines } from "../shared/invoice-lines.js";
import { billingReferences, feeSubtotal, maskedNpwp } from "../shared/invoice-withholding.js";

export const invoiceCancellationNotice = "This booking is cancelled or expired. Please do not make a payment for this invoice.";
export const collaborationCancellationNotice = "This invoice has been cancelled. Please do not make a payment.";

// Keep issued names and line items verbatim when localizing the surrounding labels.
function InvoiceText({ value }) {
  return value;
}

export function InvoicePaper({ invoice: i, settings: s, payments = [], standalone = false, today = todayAtStudio(s.timezone), preview = false }) {
  const [copyState, setCopyState] = useState("Copy payment details");
  const [copyStatus, setCopyStatus] = useState("");
  const cancelled = i.cancelled_at || i.booking_status === "cancelled";
  const collab = i.collaboration;
  const payment = invoicePayment(i, today);
  const deduction = collab?.deduction;
  const tax = collab?.tax;
  const references = collab ? billingReferences(collab) : [];
  const quantityLabel = collab?.quantityLabel || (collab?.items.some(item => item.quantity > 1) && "Quantity");
  const receipt = messageText(collab
    ? "Hello {studio}, please confirm receipt of our payment for invoice {ref}. Thank you."
    : "Hi {studio}, I would like to send a transfer receipt for invoice {ref}. Please check and confirm my payment.",
    { studio: s.businessName, ref: i.id });
  const Title = standalone ? "h1" : "span";
  const SectionHeading = standalone ? "h2" : "h3";
  return localize(
    <article className="invoice-paper" data-collaboration={collab ? "true" : undefined}
      data-deposit={payment.deposit && !i.proof_pending ? "true" : undefined}>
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
      {(!collab || !!i.proof_pending) && !cancelled && <section className="bill-focus" role="status">
        {i.proof_pending ? <strong>Transfer under review. Please do not pay again.</strong> :
          payment.now ? <>
            <section>
              <b>{payment.deposit ? "Deposit due now" : payment.deferred ? "Final payment" : "Pay now"}</b>
              <strong>{money(payment.now, s.currency)}</strong>
            </section>
            <section>
              <b>{payment.deposit ? "Final payment due" : "Due"}</b>
              <p>{dateLabel(i.due, {year:"numeric"})}</p>
              {payment.deposit && <small>Remaining after deposit: {money(payment.balance - payment.now, s.currency)}</small>}
            </section>
          </> : <strong>Paid in full</strong>}
        {i.booking_status === "confirmed" && <p>Appointment confirmed</p>}
      </section>}
      <div className="invoice-address">
        <div>
          <SectionHeading className="invoice-meta-label">Billed To</SectionHeading>
          <p className="invoice-client"><InvoiceText value={i.client} /></p>
          {tax?.clientNpwp && <p>NPWP: {maskedNpwp(tax.clientNpwp)}</p>}
          {collab?.address && <p className="invoice-lines"><InvoiceText value={collab.address} /></p>}
          {collab?.contact && <p>PIC: <InvoiceText value={collab.contact} /></p>}
          {collab?.po && <p>PO: <InvoiceText value={collab.po} /></p>}
        </div>
        {collab && <div>
          <SectionHeading className="invoice-meta-label">Billed By</SectionHeading>
          <p className="invoice-client invoice-lines"><InvoiceText value={collab.issuer || s.businessName} /></p>
          {tax?.issuerNpwp && <p>NPWP: {maskedNpwp(tax.issuerNpwp)}</p>}
          {collab.issuerAddress && <p className="invoice-lines"><InvoiceText value={collab.issuerAddress} /></p>}
        </div>}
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
      {collab && <p className="invoice-campaign">
        <strong>Collaboration</strong> · <InvoiceText value={collab.brand} />
        {collab.campaign && <> · <InvoiceText value={collab.campaign} /></>}
      </p>}
      {references.length > 0 && <dl className="invoice-tax-refs">
        {references.map(([name,number,date]) => <React.Fragment key={name}>
          <dt>{name}</dt>
          <dd><InvoiceText value={number} />{date && ` · ${dateLabel(date,{ year:"numeric" })}`}</dd>
        </React.Fragment>)}
      </dl>}
      {cancelled && <p className="small-copy invoice-cancelled-notice">
        {i.cancelled_at ? collaborationCancellationNotice : invoiceCancellationNotice}
      </p>}
      <table className="invoice-items">
        <thead>
          <tr>
            <th scope="col">Description</th>
            {quantityLabel && <th scope="col">{quantityLabel === "Quantity" ? "Quantity" : <InvoiceText value={quantityLabel} />}</th>}
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoiceLines(i).map((item, index) => (
            <tr key={index} className="invoice-item">
              <td>{item.label ? item.description : <InvoiceText value={item.description} />}</td>
              {quantityLabel && <td>{item.quantity ?? 1}</td>}
              <td><strong>{money(item.amount, s.currency)}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="invoice-calculation">
        {(deduction || tax?.ppn != null) && <p><span>Subtotal</span><span>{money(feeSubtotal(collab),s.currency)}</span></p>}
        {tax?.ppn != null && <>
          <p className="invoice-tax-base"><span>Tax base (DPP)</span><span>{money(tax.dpp,s.currency)}</span></p>
          <p><span>PPN</span><span>{money(tax.ppn,s.currency)}</span></p>
        </>}
        {deduction && <p><span><InvoiceText value={deduction.label} /></span><span>−{money(deduction.amount, s.currency)}</span></p>}
        {(!collab || i.paid > 0 || cancelled) && <>
          <p>
            <span>Total</span>
            <strong>{money(i.amount, s.currency)}</strong>
          </p>
          <p>
            <span>Payment received</span>
            <span>{money(i.paid, s.currency)}</span>
          </p>
        </>}
        {!cancelled && (
          <p className="balance">
            <span>{collab && !i.paid ? (collab.pph21 ? "Total" : "Total payable") : "Balance due"}</span>
            <strong>{money(i.amount - i.paid, s.currency)}</strong>
          </p>
        )}
      </div>
      {(tax?.ppn != null || collab?.taxRefs?.faktur || collab?.taxRefs?.buktiPotong) &&
        <p className="small-copy invoice-tax-note">This commercial invoice does not replace an official tax document.</p>}
      {!cancelled && !i.proof_pending && payment.balance > 0 && collab?.paymentTerms && (
        <div className="invoice-terms">
          <SectionHeading className="invoice-history-title">Payment terms</SectionHeading>
          <p className="invoice-lines"><InvoiceText value={collab.paymentTerms} /></p>
        </div>
      )}
      {i.booking_status === "pending" && <p className="small-copy invoice-pending-notice">
        {payment.deferred || !payment.balance ? "Appointment awaiting confirmation" :
          i.payment_mode === "full" || !payment.deposit
          ? "Rien will check availability after verifying full payment." : bookingMessage("bookingConfirmation")}
      </p>}
      {!cancelled && !i.proof_pending && payment.now > 0 && i.bank_details && (
        <div className="bank-details">
          <SectionHeading className="invoice-history-title">Payment details</SectionHeading>
          <p className="invoice-bank-account">{i.bank_details}</p>
          {!preview && <button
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
          </button>}
          <span className="sr-only" role="status">{copyStatus}</span>
          <p className={collab ? "small-copy no-print" : "small-copy"}>
            {collab ? "Please include the invoice number with your payment confirmation." :
              messageText("After transferring, send your receipt with invoice {id} to the studio. Payments are checked and recorded manually; the balance updates after the studio records your payment.", { id: i.id })}
          </p>
          {!preview && validWhatsApp(s.phone) && (
            <a
              className="button secondary small no-print"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(receipt)}`}
            >
              <MessageCircle size={15} aria-hidden="true" /> Contact studio about payment
            </a>
          )}
        </div>
      )}
      <InvoicePaymentHistory payments={payments} currency={s.currency} heading={SectionHeading} />
      <div className="invoice-thanks">
        {collab ? "Thank you for your trust and collaboration." : messageText("Thank you for choosing {businessName}.", { businessName: s.businessName })}<br />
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
