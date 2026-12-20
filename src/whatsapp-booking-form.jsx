import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "@astryxdesign/core/Drawer";
import { ArrowLeft, Check, ClipboardPaste } from "./icons.jsx";
import { DEFAULT_STUDIO_TIMEZONE } from "../shared/studio-time.js";
import { Button, Field, MoneyField, money, timezoneLabel } from "./ui-shared.jsx";
import { offsetBookingTime } from "./studio-booking-time.js";
import { matchBookings, sameClient, smartPaste } from "./smart-paste.js";
import { BookingUpdate, ClientReview, MissingReply } from "./paste-booking.jsx";
import { FinanceReview } from "./paste-finance.jsx";
import { valueOf } from "./studio-records.js";
import { balanceDeadline } from "../shared/money-alerts.js";
import { PaymentTerms } from "./invoice-terms.jsx";

const fields = ["name", "phone", "email", "serviceId", "date", "partySize", "readyBy", "address", "maps_url", "patokan", "notes"];
const types = { booking:"New booking", update:"Update booking", move:"Reschedule", cancel:"Cancellation request",
  client:"Client profile", brand:"Brand or collaboration", invoice:"Personal invoice", payment:"Payment", expenses:"Expenses" };
const maxChatLength = 20000;

export function WhatsAppBooking({ services, settings, today, onClose, onSave, data, action, commands }) {
  const [kind, choose] = useState("");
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
  const [terms, setTerms] = useState("deposit");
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
  }, [reviewing,draft?.kind]);

  function review(event, followUp = "") {
    event.preventDefault();
    if (!chat.trim()) {
      setError("Paste at least one message to continue.");
      return;
    }
    const combined = followUp ? `${chat}\n${followUp}` : chat;
    const parsed = smartPaste(combined,activeServices,today,settings.currency);
    const type = followUp ? "booking" : kind || parsed.kind;
    setChat(combined);
    setShowChat(true);
    setDraft({...parsed,kind:data.tools || type==="update" ? type : "booking"});
    if (!followUp) {
      setTransport("");
      setStartOverride(null);
      setTerms("deposit");
    } else if (parsed.fields.transport?.conflict) setTransport("");
    setValues(Object.fromEntries(fields.map(field=>{
      const manual = followUp && values[field] !== (draft.fields[field]?.value ?? "");
      return [field,manual ? values[field] : parsed.fields[field]?.value ?? ""];
    })));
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
      email: values.email,
      address: values.address,
      maps_url: values.maps_url,
      patokan: values.patokan,
      notes: values.notes,
      transport_fee: Number(transport),
      payment_mode: balanceDeadline(values.date) <= today ? "full" : terms,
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
            source?.check ? source.check + " · " + messageLabel : fieldName === "maps_url" ? "Optional" : "Not found · Fill in"}
          {hint && <span> · {hint}</span>}
        </small>
      </div>
    );
  }

  const missing = [
    ["name", "client name"], ["phone", "WhatsApp number"], ["serviceId", "package"],
    ["date", "date"], ["partySize", "number of people"], ["readyBy", "ready-by time"],
    ["address", "makeup address"],
  ].filter(([field]) => !values[field]?.trim() && !(field === "address" && values.maps_url?.trim()));
  const matches = draft ? matchBookings(data.bookings,draft.kind==="booking" ? {
    bookingId:draft.bookingId, fields:{phone:{value:values.phone},name:{value:values.name},email:{value:values.email}},
  } : draft) : [];
  const reviewProps = {draft, data, action, commands, busy, error, submit:async run => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await run(setError); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }};
  const zone = timezoneLabel(settings.timezone);
  const contacts = valueOf(data,"clients").filter(c=>sameClient(c,values));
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
        {!reviewing ? "Smart Paste" : draft.kind === "booking" ? "Review booking draft" : types[draft.kind]}
      </h1>
      <p className="wa-intro">{reviewing
        ? "Compare the draft with the original messages before saving."
        : "Paste a WhatsApp conversation. Check the details before saving anything."}</p>
      {!reviewing ? (
        <form className="wa-pane wa-paste" onSubmit={review}>
          <div className="field wa-field">
            <label htmlFor={baseId + "chat"}>WhatsApp messages</label>
            <textarea
              id={baseId + "chat"}
              rows={7}
              required
              maxLength={maxChatLength}
              value={chat}
              onChange={(event) => { setChat(event.target.value); setError(""); }}
              aria-describedby={baseId + "private"}
              placeholder="Paste messages here"
              spellCheck={false}
            />
            <small id={baseId + "private"}>Studio reads the chat in this tab and saves only the fields you submit.</small>
          </div>
          <Field label="Import as">
            <select value={kind} onChange={e=>choose(e.target.value)}>
              <option value="">Auto detect</option>
              {Object.entries(types).filter(([key])=>data.tools || ["booking","update"].includes(key))
                .map(([key,title])=><option key={key} value={key}>{title}</option>)}
            </select>
          </Field>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="wa-actions">
            <Button type="submit" disabled={!chat.trim()}><ClipboardPaste size={17} aria-hidden="true" /> Review draft</Button>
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
          {["update","move","cancel"].includes(draft.kind) ? <BookingUpdate {...reviewProps} matches={matches} /> :
            draft.kind === "client" ? <ClientReview {...reviewProps} /> :
            draft.kind !== "booking" ? <FinanceReview {...reviewProps} /> :
          <form className="wa-pane" onSubmit={save}>
            {missing.length > 0 && <p className="wa-missing" role="status">
              <strong>Check with the client:</strong> {missing.map(([, label]) => label).join(", ")}.
            </p>}
            {matches.length > 0 && <section className="wa-missing">
              <p>Possible existing booking: {matches.map(b=>`${b.name}, ${b.date} ${b.time}`).join("; ")}</p>
              <Button secondary onClick={()=>setDraft({...draft,kind:"update"})}>Review as update</Button>
              <label className="desk-check"><input key={matches.map(b=>b.id).join()} type="checkbox" required />This is a separate booking.</label>
            </section>}
            <fieldset disabled={busy}>
              <legend>Client details</legend>
              {contacts.map(c=><p key={c.id}>Client Book: {c.name} · {c.phone}
                {(!values.name || (!values.phone && c.phone) || (!values.email && c.email)) &&
                  <Button secondary onClick={()=>setValues({...values,name:values.name || c.name,phone:values.phone || c.phone,email:values.email || c.email})}>
                    Fill missing contact details
                  </Button>}
              </p>)}
              <div className="wa-grid">
                {field("name", "Client name", { required: true, maxLength: 100 })}
                {(draft.fields.email || values.email) && field("email","Client email",{type:"email",maxLength:200})}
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
                {field("maps_url", "Google Maps link", { type:"url", maxLength:2000 })}
                {field("patokan", "Patokan / landmark", { maxLength: 500 })}
                {field("notes", "Notes", { input: "textarea", rows: 2, maxLength: 2000, wide: true })}
              </div>
            </fieldset>
            {missing.length > 0 && <MissingReply missing={missing} phone={values.phone}
              remaining={maxChatLength-chat.length-1} append={review} />}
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
              <PaymentTerms date={values.date} today={today} mode={terms} onChange={setTerms} />
              {service && validGroup && <strong>Total: {money(service.price * party + Number(transport), settings.currency)}</strong>}
              <p>Saving adds a pending booking without messaging the client.</p>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="wa-actions">
                <Button type="submit" disabled={!canSave || busy}>{busy ? "Saving…" : "Save pending booking"}</Button>
                <Button secondary onClick={onClose} disabled={busy}>Cancel</Button>
              </div>
            </div>
          </form>}
        </section>
      )}
    </section>
  );
}
