import React, { useState, useEffect, useId, useRef } from "react";
import { ArrowUpRight, ArrowRight, CalendarDays, Clock3, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { bookingMessage, clientLanguageQuery, clientLocale, localize, t } from "./i18n.jsx";
import { addDays } from "../shared/studio-time.js";
import { offsetBookingTime } from "./studio-booking-time.js";
import { api, money, dateLabel, timezoneLabel, durationLabel, whatsapp, validWhatsApp, messageText, Button, Field, MoneyField, Modal, variantLabel } from "./ui-shared.jsx";

export function BookingModal({
  service: initialService,
  variants = [],
  ownerMode = false,
  settings: s,
  today,
  onClose,
}) {
  const [service, setService] = useState(initialService);
  const [weekStart, setWeekStart] = useState(today),
    [weekAvailability, setWeekAvailability] = useState(null),
    [dateAvailability, setDateAvailability] = useState(null),
    [dateAttempt, startDateAttempt] = useState(0),
    [availabilityAttempt, setAvailabilityAttempt] = useState(0),
    [partySize, setPartySize] = useState("1"),
    [readyBy, setReadyBy] = useState("");
  const [date, setDate] = useState(today),
    [selection, setSelection] = useState(null),
    [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [locationError, setLocationError] = useState(null),
    [result, setResult] = useState(null);
  const [transport, setTransport] = useState("");
  const [startOverride, setStartOverride] = useState(null);
  const [details, setDetails] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    patokan: "",
    maps_url: "",
    notes: "",
  });
  const pointerSubmit = useRef(false);
  const nextHintId = useId();
  const partyCount = /^\d+$/.test(partySize) ? Number(partySize) : 1;
  const inquiry =
    partySize === "5+" || (partyCount > 1 && service.duration !== 120);
  const groupQuery =
    "&party_size=" + partyCount + "&ready_by=" + encodeURIComponent(readyBy);
  const requestKey = `${service.id}:${groupQuery}:${availabilityAttempt}`;
  const weekKey = `${weekStart}:${requestKey}`;
  const dateKey = `${date}:${requestKey}:${dateAttempt}`;
  const weekResult = weekAvailability?.key === weekKey ? weekAvailability : null;
  const dateInWeek = date >= weekStart && date <= addDays(weekStart, 6);
  const dateResult = dateInWeek
    ? weekResult?.failed
      ? { key: dateKey, failed: true }
      : weekResult?.days?.[date]
        ? { key: dateKey, ...weekResult.days[date] }
        : null
    : dateAvailability?.key === dateKey
      ? dateAvailability
      : null;
  const slots = dateResult?.slots ?? [];
  const time = ownerMode
    ? startOverride ?? offsetBookingTime(readyBy, -service.duration * partyCount)
    : selection?.key === dateKey && slots.includes(selection.time)
    ? selection.time
    : "";
  const studioTimeValid = Boolean(readyBy && time && time < readyBy);
  const chooseDate = (next) => {
    if (next === date) return;
    setSelection(null);
    setError("");
    startDateAttempt((n) => n + 1);
    setDate(next);
  };
  const retryAvailability = () => setAvailabilityAttempt((n) => n + 1);
  useEffect(() => {
    if (ownerMode || inquiry) return;
    const controller = new AbortController();
    api(
      `/availability?service=${service.id}&date=${weekStart}&days=7${groupQuery}`,
      undefined,
      "GET",
      controller.signal,
    ).then(
      (response) => {
        if (!controller.signal.aborted) {
          setWeekAvailability({ key: weekKey, days: response.days || {} });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setWeekAvailability({ key: weekKey, failed: true });
        }
      },
    );
    return () => controller.abort();
  }, [weekKey, inquiry, ownerMode]);
  useEffect(() => {
    if (ownerMode || inquiry || dateInWeek) return;
    const controller = new AbortController();
    api(
      `/availability?service=${service.id}&date=${date}${groupQuery}`,
      undefined,
      "GET",
      controller.signal,
    ).then(
      (response) => {
        if (!controller.signal.aborted) {
          setDateAvailability({ key: dateKey, ...response });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setDateAvailability({ key: dateKey, failed: true });
        }
      },
    );
    return () => controller.abort();
  }, [dateKey, inquiry, dateInWeek, ownerMode]);
  async function submit(e) {
    e.preventDefault();
    const animateReceipt = pointerSubmit.current;
    pointerSubmit.current = false;
    if (!ownerMode && !details.address.trim() && !details.maps_url.trim()) {
      setError("");
      setLocationError({ message: "Enter a makeup address or a Google Maps link." });
      return;
    }
    setBusy(true);
    setError("");
    setLocationError(null);
    try {
      const result = await api(ownerMode ? "/studio/bookings" : "/bookings", {
        service_id: service.id,
        quoted_price: service.price * partyCount,
        party_size: partyCount,
        ready_by: ownerMode || partyCount > 1 ? readyBy : "",
        date,
        time,
        ...details,
        ...(ownerMode ? { transport_fee: Number(transport) } : {}),
      });
      setResult({ ...result, animateReceipt });
      if (!ownerMode)
        try {
          const saved = JSON.parse(
            localStorage.getItem("rien-bookings") || "[]",
          );
          localStorage.setItem(
            "rien-bookings",
            JSON.stringify(
              [
                {
                  id: result.id,
                  token: result.token,
                  service: service.name,
                  date,
                  time,
                },
                ...(Array.isArray(saved) ? saved : []),
              ].slice(0, 5),
            ),
          );
        } catch {}
    } catch (e) {
      if (e.message === "Please enter a valid Google Maps link.") {
        setLocationError({ field: "maps_url", message: e.message });
      } else if (e.message === "Please enter a valid makeup address.") {
        setLocationError({ field: "address", message: e.message });
      } else {
        setError(e.message);
      }
      if (e.message.includes("price changed")) {
        try {
          const latest = await api("/public");
          const updated = latest.services.find((item) => item.id === service.id);
          if (updated) setService(updated);
        } catch {}
      }
      if (e.message.includes("no longer")) {
        setStep(0);
        if (!ownerMode) retryAvailability();
      }
    } finally {
      setBusy(false);
    }
  }
  if (result && ownerMode)
    return (
      <Modal title="Booking saved." onClose={onClose} status={bookingMessage("ownerBookingSaved")}>
        <p>{bookingMessage("ownerBookingSaved")}</p>
        <p>{bookingMessage("bookingConfirmation")}</p>
        <Button type="button" onClick={onClose}>
          Return to bookings <ArrowUpRight size={16} aria-hidden="true" />
        </Button>
      </Modal>
    );
  if (result)
    return localize(
      <Modal title="Request received, not confirmed yet." onClose={onClose} status={bookingMessage("bookingConfirmation")} steadyBackdrop>
        <div key="booking-receipt" className="booking-success" data-animate={result.animateReceipt ? "" : undefined}>
          <span className="success-icon" aria-hidden="true">
            <Clock3 size={32} aria-hidden="true" />
          </span>
          <p>{bookingMessage("requestReceived", { name: details.name.split(" ")[0] })}</p>
          <a
            className="button full"
            href={"/booking/" + result.token + clientLanguageQuery}
            aria-describedby="booking-status-hint"
          >
            View booking status
          </a>
          <p id="booking-status-hint" className="small-copy muted booking-status-hint">
            Keep this private status link to check your booking, request a
            different time, or request a cancellation.
          </p>
          <div className="summary-box booking-dossier-summary">
            <strong>{service.name}</strong>
            <dl className="booking-dossier-meta">
              <div>
                <dt>{clientLocale === "id-ID" ? "Jadwal" : "Schedule"}</dt>
                <dd>
                  {dateLabel(date, { weekday: "long", year: "numeric" })} · {time}{" "}
                  {timezoneLabel(s.timezone)}
                </dd>
              </div>
              <div>
                <dt>{clientLocale === "id-ID" ? "Estimasi paket" : "Package estimate"}</dt>
                <dd>
                  {money(service.price * partyCount, s.currency)} ·{" "}
                  {durationLabel(service.duration * partyCount)}
                </dd>
              </div>
              <div>
                <dt>{clientLocale === "id-ID" ? "Referensi" : "Reference"}</dt>
                <dd>{result.id}</dd>
              </div>
            </dl>
          </div>
          <p className="muted small-copy">
            {bookingMessage("bookingConfirmation")}
          </p>
          <p className="muted small-copy">
            No payment has been taken. Unconfirmed requests expire after 24
            hours. Your notes are saved in the studio; they are not included in
            the WhatsApp draft for privacy. If you have not heard back, contact
            the studio before requesting again.
          </p>
          <div className="booking-success-actions">
            {validWhatsApp(s.phone) && (
              <a
                className="button secondary full"
                href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(bookingMessage("quoteRequest", { studio: s.businessName, service: t(service.name), date, time, zone: timezoneLabel(s.timezone), name: details.name, ref: result.id }))}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={18} aria-hidden="true" /> Send the details on WhatsApp (optional)
              </a>
            )}
            <Button secondary onClick={onClose} className="full">
              Back to services
            </Button>
          </div>
        </div>
      </Modal>,
    );
  return localize(
    <Modal
      title={
        step === 0
          ? "Choose a date and time."
          : ownerMode ? "Add client details" : "Add your details."
      }
      onClose={onClose}
      status={busy ? ownerMode ? "Saving…" : t("Sending your request…") : ""}
      steadyBackdrop={!ownerMode}
      footer={step === 0 ? (
        <div className="booking-continue" hidden={inquiry}>
          <p className="booking-next-hint" id={nextHintId}>
            {date && time ? bookingMessage("selectedDate", { date: dateLabel(date, { weekday: "short" }), time, zone: timezoneLabel(s.timezone) })
              : ownerMode ? "Enter Ready by to suggest a start time." : t("Choose an available time to continue.")}
          </p>
          <Button type="submit" form="booking-request" className="full" aria-describedby={nextHintId} disabled={(ownerMode ? !studioTimeValid : !time) || inquiry}>
            {ownerMode ? "Continue to client details" : t("Continue to your details")} <ArrowRight size={17} aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    >
      <div className="booking-service">
        <CalendarDays size={23} aria-hidden="true" />
        <div>
          <strong>{service.name}</strong>
          <span>
            {durationLabel(service.duration * partyCount)}{ownerMode && " default"} ·{" "}
            {money(service.price * partyCount, s.currency)}
            {step === 1 && partyCount > 1 && <> · {messageText("{count} people", { count: partyCount })}</>}
          </span>
        </div>
        <span className="step-indicator">{step + 1} / 2</span>
      </div>
      {step === 0 && <>
      {variants.length > 1 && (
        <Field label="Choose your package">
          <select
            value={service.id}
            onChange={(e) => {
              setService(
                variants.find((item) => item.id === Number(e.target.value)),
              );
              setSelection(null);
              setError("");
              setStep(0);
            }}
          >
            {variants.map((item) => (
              <option key={item.id} value={item.id}>
                {ownerMode ? item.name : variantLabel(item)}{" "}
                · {money(item.price, s.currency)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="How many people?">
        <select
          value={partySize}
          onChange={(e) => {
            setPartySize(e.target.value);
            setSelection(null);
            setError("");
            if (!ownerMode && e.target.value === "1") setReadyBy("");
            setStep(0);
          }}
        >
          <option value="1">1 person</option>
          <option value="2">2 people (4 hours)</option>
          <option value="3">3 people (6 hours)</option>
          <option value="4">4 people (8 hours)</option>
          {ownerMode ? (
            [5, 6, 7, 8].map((size) => (
              <option key={size} value={size}>
                {size} people ({size * 2} hours)
              </option>
            ))
          ) : (
            <option value="5+">5+ people (group inquiry)</option>
          )}
        </select>
      </Field>
      {partySize !== "1" && (
        <div className="summary-box">
          <strong>
            {inquiry
              ? "Group quote required. No slot will be booked."
              : ownerMode ? "Suggested timing uses two hours per person." : "One artist. Two hours per person, back to back."}
          </strong>
          <p>
            {inquiry
              ? "Contact Rien to agree on the exact headcount, package and schedule."
              : "The total shown covers everyone in the same package. Transport is quoted separately."}
          </p>
          {(!ownerMode || inquiry) && <Field
            label="Everyone ready by"
            type="time"
            value={readyBy}
            form="booking-request"
            required={!inquiry}
            onChange={(e) => {
              setReadyBy(e.target.value);
              setSelection(null);
              setError("");
              setStep(0);
            }}
          />}
          {inquiry && (
            <>
              <Field
                label="Event date"
                type="date"
                min={today}
                max={addDays(today, 90)}
                value={date}
                onChange={(e) => chooseDate(e.target.value)}
              />
              {validWhatsApp(s.phone) ? (
                <a
                  className="button secondary"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(messageText("Hi {studio}, group inquiry: {count} people for {service} on {date}, everyone ready by {ready} {zone}. Rien works alone, at two hours per person. Please quote a feasible consecutive schedule, location and total price.", { studio: s.businessName, count: partySize, service: t(service.name), date, ready: readyBy || t("(please discuss)"), zone: timezoneLabel(s.timezone) }))}`}
                >
                  Ask for a group quote
                </a>
              ) : (
                <p>
                  Contact the studio directly for a group quote before
                  requesting.
                </p>
              )}
            </>
          )}
        </div>
      )}
      </>}
      <form
        key={step}
        id="booking-request"
        data-step={step}
        hidden={inquiry}
        onInvalidCapture={() => { pointerSubmit.current = false; }}
        onSubmit={
          step === 0
            ? (e) => {
                e.preventDefault();
                if (ownerMode ? studioTimeValid : time) setStep(1);
              }
            : submit
        }
      >
        {step === 0 && ownerMode ? (
          <>
            <div className="form-section-title">
              <h3>Appointment timing</h3>
              <span>{timezoneLabel(s.timezone)}</span>
            </div>
            <div className="form-grid">
              <Field label="Date" type="date" min={today} max={addDays(today, 90)} value={date}
                required onChange={(e) => chooseDate(e.target.value)} />
              <Field label="Ready by" type="time" required value={readyBy}
                onChange={(e) => { setReadyBy(e.target.value); setError(""); }} />
              <Field label="Start time" type="time" required value={time}
                onChange={(e) => { setStartOverride(e.target.value); setError(""); }} />
            </div>
            <p className="muted small-copy">Ready by is when makeup finishes. You can change the suggested start time.</p>
            {readyBy && time && !studioTimeValid && <p className="error" role="alert">Start time must be before Ready by.</p>}
          </>
        ) : step === 0 ? (
          <>
            <div className="form-section-title">
              <h3>Choose your date</h3>
              <span>{timezoneLabel(s.timezone)}</span>
            </div>
            <div className="date-week-controls">
              <button
                type="button"
                className="text-button"
                disabled={weekStart <= today}
                onClick={() =>
                  setWeekStart(
                    addDays(weekStart, -7) < today
                      ? today
                      : addDays(weekStart, -7),
                  )
                }
              >
                <ChevronLeft size={16} aria-hidden="true" /> Earlier dates
              </button>
              <button
                type="button"
                className="text-button"
                disabled={weekStart >= addDays(today, 84)}
                onClick={() => setWeekStart(addDays(weekStart, 7))}
              >
                Later dates <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="date-grid">
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map(
                (d) => {
                  const dayResult = d === date ? dateResult : weekResult?.days?.[d];
                  const open = dayResult?.slots?.length;
                  const status = open === undefined ? ""
                    : dayResult.reasonCode === "ready_by_too_early" ? bookingMessage("readyByDateStatus")
                      : open ? t("Open") : t("No slots");
                  const failed = d === date ? dateResult?.failed : weekResult?.failed;
                  const label = dateLabel(d, { weekday: "long", year: "numeric" });
                  return (
                    <button
                      type="button"
                      key={d}
                      className={"date-button " + (d === date ? "selected" : "")}
                      onClick={() => chooseDate(d)}
                      aria-pressed={d === date}
                      aria-label={status ? `${label}, ${status}` : label}
                      disabled={d > addDays(today, 90)}
                    >
                      <span>
                        {dateLabel(d, { weekday: "short" }).split(",")[0].split(" ")[0]}
                      </span>
                      <strong>{new Date(d + "T12:00").getDate()}</strong>
                      <small>{dateLabel(d, { month: "short", day: undefined })}</small>
                      <small className={open ? "day-open" : "day-full"}>
                        {status || (failed ? "–" : "…")}
                      </small>
                    </button>
                  );
                },
              )}
            </div>
            {weekResult?.failed && !dateResult?.failed && (
              <p className="small-copy" role="status">
                {bookingMessage("weekError")}{" "}
                <button type="button" className="text-button" onClick={retryAvailability}>
                  {bookingMessage("retryAvailability")}
                </button>
              </p>
            )}
            <Field
              label="Or choose another date"
              type="date"
              value={date}
              min={today}
              max={addDays(today, 90)}
              onChange={(e) => {
                const d = e.target.value;
                if (d) {
                  chooseDate(d);
                  if (d < weekStart || d > addDays(weekStart, 6))
                    setWeekStart(d);
                }
              }}
              required
            />
            <div className="form-section-title">
              <h3>Available times</h3>
              <span>{durationLabel(service.duration * partyCount)}</span>
            </div>
            {!dateResult ? (
              <div className="inline-empty" role="status">Checking availability…</div>
            ) : dateResult.failed ? (
              <div className="inline-empty">
                <p role="alert">{bookingMessage("availabilityError")}</p>
                <button type="button" className="text-button" onClick={retryAvailability}>
                  {bookingMessage("retryAvailability")}
                </button>
              </div>
            ) : slots.length ? (
              <div className="time-grid">
                {slots.map((t) => (
                  <button
                    type="button"
                    key={t}
                    className={"time-button " + (time === t ? "selected" : "")}
                    aria-pressed={time === t}
                    onClick={() => setSelection({ key: dateKey, time: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <div className="inline-empty" role="status">
                {dateResult.reasonCode === "ready_by_too_early"
                  ? bookingMessage("readyByUnavailable", {
                    duration: durationLabel(service.duration * partyCount).trim(),
                    ready: readyBy,
                    start: s.hoursStart,
                    end: s.hoursEnd,
                    zone: timezoneLabel(s.timezone),
                  })
                  : dateResult.reason || "No times available on this date. Try another day."}
              </div>
            )}
            <p className="muted small-copy">
              Times shown in {timezoneLabel(s.timezone)}. {bookingMessage("bookingConfirmation")}
            </p>
          </>
        ) : (
          <>
            <div className="selected-date">
              <CalendarDays size={17} aria-hidden="true" /> {bookingMessage("selectedDate", {
                date: dateLabel(date, { weekday: "short" }),
                time,
                zone: timezoneLabel(s.timezone),
              })}
              <button
                type="button"
                className="text-button"
                onClick={() => setStep(0)}
              >
                {t("Change date or package")}
              </button>
            </div>
            <div className="form-grid booking-contact">
              <Field
                label={ownerMode ? "Client name" : "Your name"}
                autoComplete="name"
                enterKeyHint="next"
                value={details.name}
                onChange={(e) =>
                  setDetails({ ...details, name: e.target.value })
                }
                maxLength={100}
                required
              />
              <Field
                label="WhatsApp / phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="next"
                placeholder="+62 812 3456 7890"
                value={details.phone}
                onChange={(e) =>
                  setDetails({ ...details, phone: e.target.value })
                }
                required
              />
            </div>
            <Field
              label="Email (optional)"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              enterKeyHint="next"
              value={details.email}
              onChange={(e) =>
                setDetails({ ...details, email: e.target.value })
              }
            />
            <BookingLocationFields
              location={details}
              onChange={(field, value) => {
                setDetails({ ...details, [field]: value });
                if (
                  locationError &&
                  (locationError.field === field ||
                    (!locationError.field && field !== "patokan"))
                ) {
                  setLocationError(null);
                }
              }}
              error={locationError}
              onInvalidMaps={(e) => {
                e.preventDefault();
                setError("");
                setLocationError({
                  field: "maps_url",
                  message: "Please enter a valid Google Maps link.",
                });
              }}
              publicRequest={!ownerMode}
            />
            <Field label="Anything you’d like us to know? (optional)">
              <textarea
                placeholder="Your occasion or preferred look…"
                maxLength={2000}
                value={details.notes}
                onChange={(e) =>
                  setDetails({ ...details, notes: e.target.value })
                }
              />
            </Field>
            {ownerMode ? (
              <>
                <MoneyField label={`Transport fee (${s.currency}, optional)`} currency={s.currency}
                  value={transport} onChange={(e) => setTransport(e.target.value)} />
                <p className="muted small-copy">Saving doesn't message the client.</p>
              </>
            ) : (
              <>
                <p className="muted small-copy">
                  By sending this request, you agree to be contacted by the studio
                  about your booking. No payment is taken here.
                </p>
                <BookingTerms />
                <label className="terms-consent">
                  <input type="checkbox" required /> <span>{bookingMessage("termsConsent")}</span>
                </label>
              </>
            )}
            <p className="small-copy">
              {bookingMessage("bookingConfirmation")}
            </p>
          </>
        )}
        <div role="alert">
          {error && <p className="error">{error}</p>}
        </div>
        {step === 1 && <Button
          type="submit"
          className="full"
          disabled={busy || !time || inquiry}
          onClick={(event) => { pointerSubmit.current = step === 1 && event.detail > 0; }}
        >
          {busy
            ? ownerMode ? "Saving…" : "Sending your request…"
            : ownerMode
              ? "Save pending booking"
              : "Send booking request"}{" "}
          <ArrowRight size={17} aria-hidden="true" />
        </Button>}
      </form>
      {step === 0 && (
        <details className="booking-package-details">
          <summary>{t("Package details")}</summary>
          <p className="small-copy booking-description">{service.description}</p>
        </details>
      )}
    </Modal>,
  );
}

function BookingTerms() {
  return (
    <div className="booking-terms">
      <ul className="booking-terms-key">
        {["termsDeposit", "termsPayment", "termsCancellation", "termsTransport"]
          .map((key) => <li key={key}>{bookingMessage(key)}</li>)}
      </ul>
      <details className="booking-terms-details">
        <summary>{bookingMessage("termsTitle")}</summary>
        <ul>
          {["termsPackage", "termsTiming", "termsSpace", "termsPreparation"]
            .map((key) => <li key={key}>{bookingMessage(key)}</li>)}
        </ul>
        <a href={`/pricelists/moment${clientLanguageQuery}#guide-appointment`} target="_blank" rel="noreferrer">
          {bookingMessage("termsGuide")}
        </a>
      </details>
    </div>
  );
}
export function BookingLocationFields({
  location,
  onChange,
  error,
  onInvalidMaps,
  publicRequest = false,
}) {
  const helpId = useId();
  const errorId = useId();
  const address = useRef(null);
  const maps = useRef(null);
  const invalid = (field) => !!error && (!error.field || error.field === field);
  const describedBy = (field) =>
    invalid(field) ? `${helpId} ${errorId}` : helpId;
  useEffect(() => {
    if (error) (error.field === "maps_url" ? maps : address).current?.focus();
  }, [error]);
  return localize(
    <fieldset className="booking-location">
      <legend>
        {publicRequest
          ? "Makeup location (address or Google Maps link required)"
          : "Makeup location (optional)"}
      </legend>
      {publicRequest && (
        <p className="muted small-copy">
          Home service mainly covers South and Central Jakarta. Ask Rien about other areas.
        </p>
      )}
      <p id={helpId} className="muted small-copy">
        {publicRequest
          ? "Enter the makeup address (or write “Studio”) or paste a Google Maps link. Rien quotes transport separately."
          : "Enter an address or paste a Google Maps link."}
      </p>
      <Field
        ref={address}
        label="Makeup location / address"
        autoComplete="street-address"
        enterKeyHint="next"
        value={location.address}
        maxLength={500}
        placeholder="Studio, venue or home address"
        aria-describedby={describedBy("address")}
        aria-invalid={invalid("address") || undefined}
        onChange={(e) => onChange("address", e.target.value)}
      />
      <Field
        ref={maps}
        label="Google Maps link"
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        enterKeyHint="next"
        value={location.maps_url}
        maxLength={2000}
        aria-describedby={describedBy("maps_url")}
        aria-invalid={invalid("maps_url") || undefined}
        onInvalid={onInvalidMaps}
        onChange={(e) => onChange("maps_url", e.target.value)}
      />
      {error && <p id={errorId} className="error" role="alert">{error.message}</p>}
      <Field
        label="Landmark / patokan (optional)"
        enterKeyHint="next"
        value={location.patokan}
        maxLength={500}
        onChange={(e) => onChange("patokan", e.target.value)}
      />
    </fieldset>,
  );
}
