import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "@astryxdesign/core/Drawer";
import { ArrowLeft, ArrowRight, Check, ClipboardPaste } from "./icons.jsx";
import { DEFAULT_STUDIO_TIMEZONE } from "../shared/studio-time.js";
import { Button, MoneyField, money, timezoneLabel } from "./ui-shared.jsx";
import { offsetBookingTime } from "./studio-booking-time.js";
import { parseWhatsAppBooking } from "./whatsapp-booking.js";

const fields = ["name", "phone", "serviceId", "date", "partySize", "readyBy", "address", "patokan", "notes"];
const maxChatLength = 20000;

export function WhatsAppBooking({ services, settings, today, onClose, onSave }) {
  const [desktop, setDesktop] = useState(false);
  const [showChat, setShowChat] = useState(true);
  useLayoutEffect(() => {
    const media = matchMedia("(min-width: 64rem)");
    const sync = () => setDesktop(media.matches && "showPopover" in HTMLElement.prototype);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [chat, setChat] = useState("");
  const [draft, setDraft] = useState(null);
  const [values, setValues] = useState({});
  const [startOverride, setStartOverride] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [transport, setTransport] = useState("");
  const heading = useRef(null);
  const baseId = useId();
  const reviewing = draft !== null;
  const quote = settings.currency === "IDR" && draft?.fields.transport;
  const activeServices = services.filter(({ active }) => active);
  const service = activeServices.find(({ id }) => String(id) === values.serviceId);
  const party = Number(values.partySize);
  const group = party > 1;
  const validGroup = Number.isInteger(party) && party >= 1 && party <= 8;
  const needsGroupQuote = group && service && service.duration !== 120;
  const time = startOverride ?? (service && validGroup ? offsetBookingTime(values.readyBy, -service.duration * party) : "");
  const timeInOrder = Boolean(values.readyBy && time && time < values.readyBy);
  const canSave = Boolean(service && validGroup && !needsGroupQuote && timeInOrder &&
    values.date >= today && values.name?.trim() && values.phone?.trim() && (!quote || transport !== ""));

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [reviewing]);

  function review(event) {
    event.preventDefault();
    if (!chat.trim()) {
      setError("Paste at least one message to continue.");
      return;
    }
    const parsed = parseWhatsAppBooking(chat, activeServices);
    setShowChat(true);
    setDraft(parsed);
    setTransport("");
    setValues(Object.fromEntries(fields.map((field) => [field, parsed.fields[field]?.value ?? ""])));
    setStartOverride(null);
    setError("");
  }

  function update(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setError("");
  }

  async function save(event) {
    event.preventDefault();
    if (busy || !service || !canSave) return;
    setBusy(true);
    setError("");
    const saved = await onSave({
      service_id: service.id,
      quoted_price: service.price * party,
      date: values.date,
      party_size: party,
      ready_by: values.readyBy,
      time,
      name: values.name,
      phone: values.phone,
      address: values.address,
      patokan: values.patokan,
      notes: values.notes,
      transport_fee: Number(transport),
    }, setError);
    if (!saved) setBusy(false);
  }

  function field(fieldName, label, options = {}) {
    const id = baseId + fieldName;
    const source = draft.fields[fieldName];
    const messageLabel = source?.messages ? "Messages " + source.messages.join(", ") : "Message " + source?.message;
    const { children, input: Input = "input", wide, hint, required, ...props } = options;
    const edited = values[fieldName] !== (source?.value ?? "");
    const needsCheck = !edited && (source?.conflict || source?.check);
    return (
      <div className={"field wa-field" + (wide ? " wa-field-wide" : "")}
        data-missing={missing.some(([key]) => key === fieldName) || undefined}>
        <label htmlFor={id}>{label}{required ? " (required)" : ""}</label>
        <Input
          id={id}
          value={values[fieldName]}
          onChange={(event) => update(fieldName, event.target.value)}
          aria-describedby={id + "-source"}
          required={required}
          {...props}
        >{children}</Input>
        <small className={source?.value ? "wa-found" : needsCheck ? "wa-check" : undefined} id={id + "-source"}>
          {source?.value ? <><Check size={13} aria-hidden="true" /> {edited ? "Edited · " : "Found · "}{messageLabel}</> :
            edited ? "Entered manually" : source?.conflict ? "Check: multiple matches · Choose one" :
            source?.check ? source.check + " · " + messageLabel : "Not found · Fill in"}
          {hint && <span> · {hint}</span>}
        </small>
      </div>
    );
  }

  const missing = [
    ["name", "client name"], ["phone", "WhatsApp number"], ["serviceId", "package"],
    ["date", "date"], ["partySize", "number of people"], ["readyBy", "ready-by time"],
    ["address", "makeup address"],
  ].filter(([field]) => !values[field]?.trim());
  const zone = timezoneLabel(settings.timezone);
  return (
    <section className="wa-booking" data-docked={desktop && reviewing && showChat || undefined} aria-labelledby={baseId + "heading"}>
      <button
        className="text-button wa-back"
        type="button"
        disabled={busy}
        onClick={reviewing ? () => { setDraft(null); setError(""); } : onClose}
      >
        <ArrowLeft size={17} aria-hidden="true" /> {reviewing ? "Edit pasted chat" : "Back to bookings"}
      </button>
      <div className="wa-stage" aria-label="Import steps">
        <span aria-current={!reviewing ? "step" : undefined}>1. Paste chat</span>
        <span aria-hidden="true">/</span>
        <span aria-current={reviewing ? "step" : undefined}>2. Review draft</span>
      </div>
      <h1 id={baseId + "heading"} ref={heading} tabIndex={-1}>
        {reviewing ? "Review booking draft" : "Paste from WhatsApp"}
      </h1>
      <p className="wa-intro">{reviewing
        ? "Check the pasted messages and clarify anything unclear with the client before saving."
        : "Paste the client's filled booking reply or copied messages. Studio will draft the clear details for you to review."}</p>
      {!reviewing ? (
        <form className="wa-pane wa-paste" onSubmit={review}>
          <div className="field wa-field">
            <label htmlFor={baseId + "chat"}>WhatsApp messages</label>
            <textarea
              id={baseId + "chat"}
              rows={11}
              required
              maxLength={maxChatLength}
              value={chat}
              onChange={(event) => { setChat(event.target.value); setError(""); }}
              aria-describedby={baseId + "private"}
              placeholder="Paste copied messages or text from a WhatsApp export."
              spellCheck={false}
            />
            <small id={baseId + "private"}><ClipboardPaste size={14} aria-hidden="true" /> The pasted chat stays in this tab and is not saved.</small>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="wa-actions">
            <Button type="submit" disabled={!chat.trim()}>Review draft <ArrowRight size={17} aria-hidden="true" /></Button>
          </div>
        </form>
      ) : (
        <section className="wa-review">
          {desktop ? <>
            <button type="button" className="text-button wa-toggle" aria-expanded={showChat}
              onClick={() => setShowChat(!showChat)}>{showChat ? "Hide" : "Show"} original chat</button>
            <Drawer isOpen={showChat} onOpenChange={setShowChat} label="Original WhatsApp chat"
              hasScrim={false} width="min(32vw, 26rem)" padding={5}>
              <aside className="wa-source">
                <header><h2>Original chat</h2><Button secondary onClick={() => setShowChat(false)}>Close</Button></header>
                <p>{chat}</p>
              </aside>
            </Drawer>
          </> : <details className="wa-source wa-pane">
            <summary>Pasted chat · {draft.messages.length} {draft.messages.length === 1 ? "message" : "messages"}</summary>
            <p>{chat}</p>
          </details>}
          <form className="wa-pane" onSubmit={save}>
            {missing.length > 0 && <p className="wa-missing" role="status">
              <strong>Check with the client:</strong> {missing.map(([, label]) => label).join(", ")}.
            </p>}
            <fieldset disabled={busy}>
              <legend>Client details</legend>
              <div className="wa-grid">
                {field("name", "Client name", { required: true, maxLength: 100 })}
                {field("phone", "WhatsApp number", { required: true, type: "tel", maxLength: 40 })}
              </div>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>Appointment</legend>
              <div className="wa-grid">
                {field("serviceId", "Service package", {
                  input: "select", required: true, wide: true,
                  children: <><option value="">Choose a package</option>{activeServices.map((item) =>
                    <option key={item.id} value={item.id}>{item.name}</option>)}</>,
                })}
                {field("date", "Date", { type: "date", required: true, min: today })}
                {field("partySize", "People", { type: "number", required: true, min: 1, max: 8, step: 1 })}
                {field("readyBy", "Ready by", {
                  type: "time", required: true, hint: settings.timezone === DEFAULT_STUDIO_TIMEZONE ? "Makeup finishes (WIB)" : "Makeup finishes; verify parsed WIB time",
                })}
                <div className="field wa-field">
                  <label htmlFor={baseId + "time"}>Start time (required)</label>
                  <input
                    id={baseId + "time"}
                    type="time"
                    value={time}
                    onChange={(event) => { setStartOverride(event.target.value); setError(""); }}
                    required
                    aria-describedby={baseId + "time-hint"}
                  />
                  <small id={baseId + "time-hint"} role="status">{zone} · {needsGroupQuote
                    ? "This group needs a studio quote"
                    : values.readyBy && time && !timeInOrder ? "Start time must be before Ready by."
                    : "Suggested from Ready by. You can change it."}</small>
                </div>
              </div>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>Location &amp; notes</legend>
              <div className="wa-grid">
                {field("address", "Makeup address", { maxLength: 500 })}
                {field("patokan", "Patokan / landmark", { maxLength: 500 })}
                {field("notes", "Notes", { input: "textarea", rows: 2, maxLength: 2000, wide: true })}
              </div>
            </fieldset>
            <div className="wa-save">
              {quote && !transport && (
                <p>{quote.conflict ? "Multiple transport fees found. Check the chat and enter the agreed amount." : "Verify the transport fee before saving."} Enter 0 if waived.</p>
              )}
              {quote?.value && !transport && (
                <div className="wa-actions">
                  <Button secondary disabled={busy} onClick={() => setTransport(quote.value)}>
                    Use {money(Number(quote.value), settings.currency)} from message {quote.message}
                  </Button>
                </div>
              )}
              <MoneyField label={`Transport fee (${settings.currency}, ${quote ? "required" : "optional"})`} currency={settings.currency} required={!!quote}
                value={transport} onChange={(event) => setTransport(event.target.value)} disabled={busy} />
              {service && validGroup && <strong>Total: {money(service.price * party + Number(transport), settings.currency)}</strong>}
              <p>Saving adds a pending booking without messaging the client.</p>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="wa-actions">
                <Button type="submit" disabled={!canSave || busy}>{busy ? "Saving…" : "Save pending booking"}</Button>
                <Button secondary onClick={onClose} disabled={busy}>Cancel</Button>
              </div>
            </div>
          </form>
        </section>
      )}
    </section>
  );
}
