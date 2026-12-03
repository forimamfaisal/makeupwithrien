import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ClipboardPaste } from "lucide-react";
import { addDays, DEFAULT_STUDIO_TIMEZONE } from "../shared/studio-time.js";
import { api, Button, MoneyField, money, timezoneLabel } from "./ui-shared.jsx";
import { parseWhatsAppBooking } from "./whatsapp-booking.js";

const fields = ["name", "phone", "serviceId", "date", "partySize", "readyBy", "address", "patokan", "notes"];
const maxChatLength = 20000;

export function WhatsAppBooking({ services, settings, today, onClose, onSave }) {
  const [chat, setChat] = useState("");
  const [draft, setDraft] = useState(null);
  const [values, setValues] = useState({});
  const [selection, setSelection] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [transport, setTransport] = useState("");
  const heading = useRef(null);
  const baseId = useId();
  const reviewing = draft !== null;
  const activeServices = services.filter(({ active }) => active);
  const service = activeServices.find(({ id }) => String(id) === values.serviceId);
  const party = Number(values.partySize);
  const group = party > 1;
  const validGroup = Number.isInteger(party) && party >= 1 && party <= 8;
  const maxDate = addDays(today, 90);
  const query = reviewing && service && values.date >= today && values.date <= maxDate &&
    validGroup && (!group || (values.readyBy && service.duration === 120))
    ? new URLSearchParams({
        service: service.id, date: values.date, party_size: String(party), ready_by: values.readyBy,
      }).toString()
    : "";
  const availabilityKey = query + ":" + attempt;
  const current = query && availability?.key === availabilityKey ? availability : null;
  const slots = current?.slots ?? [];
  const time = selection?.key === availabilityKey && slots.includes(selection.time) ? selection.time : "";
  const canSave = Boolean(time && values.name?.trim() && values.phone?.trim());

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [reviewing]);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    api("/availability?" + query, undefined, "GET", controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setAvailability({ ...result, key: availabilityKey });
      },
      () => {
        if (!controller.signal.aborted) setAvailability({ key: availabilityKey, failed: true });
      },
    );
    return () => controller.abort();
  }, [query, availabilityKey]);

  function review(event) {
    event.preventDefault();
    if (!chat.trim()) {
      setError("Paste at least one message to continue.");
      return;
    }
    const parsed = parseWhatsAppBooking(chat, activeServices);
    setDraft(parsed);
    setValues(Object.fromEntries(fields.map((field) => [field, parsed.fields[field]?.value ?? ""])));
    setSelection(null);
    setError("");
  }

  function update(field, value) {
    if (["serviceId", "date", "partySize", "readyBy"].includes(field)) setSelection(null);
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
    }, (message) => {
      setError(message);
      if (message.includes("no longer available")) setAttempt((value) => value + 1);
    });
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
      <div className={"field wa-field" + (wide ? " wa-field-wide" : "")}>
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

  const zone = timezoneLabel(settings.timezone);
  return (
    <section className="wa-booking" aria-labelledby={baseId + "heading"}>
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
        <div className="wa-review">
          <form className="wa-pane" onSubmit={save}>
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
                {field("date", "Date", { type: "date", required: true, min: today, max: maxDate })}
                {field("partySize", "People", { type: "number", required: true, min: 1, max: 8, step: 1 })}
                {field("readyBy", "Ready by", {
                  type: "time", required: group, hint: settings.timezone === DEFAULT_STUDIO_TIMEZONE ? "WIB" : "Parsed in WIB; verify studio time",
                })}
                <div className="field wa-field">
                  <label htmlFor={baseId + "time"}>Start time (required)</label>
                  <select
                    id={baseId + "time"}
                    value={time}
                    onChange={(event) => { setSelection({ key: availabilityKey, time: event.target.value }); setError(""); }}
                    disabled={!slots.length}
                    required
                    aria-describedby={baseId + "time-hint"}
                  >
                    <option value="">Choose a time</option>
                    {slots.map((slot) => <option key={slot}>{slot}</option>)}
                  </select>
                  <small id={baseId + "time-hint"} role="status">{zone} · {group && service && service.duration !== 120
                    ? "This group needs a studio quote"
                    : !query ? "Complete the appointment fields"
                    : !current ? "Checking available times…"
                    : current.failed ? "Could not load times"
                    : slots.length ? "Not found · Choose an available start"
                    : current.reason || "No available times"}</small>
                  {current?.failed && <button className="text-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}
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
              <MoneyField label={`Transport fee (${settings.currency}, optional)`} currency={settings.currency}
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
          <aside className="wa-pane wa-source" aria-label="Pasted chat">
            <details open>
              <summary>Pasted chat <span>{draft.messages.length} {draft.messages.length === 1 ? "message" : "messages"}</span></summary>
              <ol>
                {draft.messages.map(({ sender, text }, index) => (
                  <li key={index}>
                    <strong>Message {index + 1}{sender ? " · " + sender : ""}</strong>
                    <p>{text}</p>
                  </li>
                ))}
              </ol>
            </details>
          </aside>
        </div>
      )}
    </section>
  );
}
