import React, { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { addDays } from "../shared/studio-time.js";
import { bookingMessage, clientLanguageQuery, localize, t } from "./i18n.jsx";
import { api, Badge, Button, dateLabel, durationLabel, Field, Logo, messageText, money, timezoneLabel, validWhatsApp, whatsapp } from "./ui-shared.jsx";

function BookingChangeForm({ token, booking, today, timezone, onRequested }) {
  const [kind, setKind] = useState(""),
    [date, setDate] = useState(booking.date),
    [time, setTime] = useState(""),
    [note, setNote] = useState(""),
    [availability, setAvailability] = useState(null),
    [availabilityAttempt, setAvailabilityAttempt] = useState(0),
    [submitting, setSubmitting] = useState(false),
    [submitError, setSubmitError] = useState("");
  useEffect(() => {
    if (kind !== "reschedule" || !date) return;
    const controller = new AbortController();
    api(`/booking/${token}/change-availability?date=${encodeURIComponent(date)}`, undefined, "GET", controller.signal)
      .then((result) => setAvailability(result))
      .catch((e) => {
        if (!controller.signal.aborted) setAvailability({ error: e.message });
      });
    return () => controller.abort();
  }, [token, kind, date, availabilityAttempt]);

  function choose(next) {
    setTime("");
    setNote("");
    setAvailability(null);
    setSubmitError("");
    setKind(next);
  }
  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      onRequested(await api(`/booking/${token}/change-requests`, { kind, date, time, note }));
    } catch (e) {
      setSubmitError(e.message);
    } finally {
      setSubmitting(false);
    }
  }
  const reschedule = kind === "reschedule";
  return localize(
    <>
      <div className="booking-change-actions">
        <Button secondary type="button" aria-pressed={reschedule} disabled={submitting} onClick={() => choose(reschedule ? "" : "reschedule")}>
          Request a reschedule
        </Button>
        <Button secondary type="button" aria-pressed={kind === "cancel"} disabled={submitting} onClick={() => choose(kind === "cancel" ? "" : "cancel")}>
          Request a cancellation
        </Button>
      </div>
      {kind && (
        <form className="booking-change-form" onSubmit={submit}>
          {reschedule && (
            <>
              <Field
                label="Proposed date"
                type="date"
                required
                min={today}
                max={addDays(today, 90)}
                value={date}
                disabled={submitting}
                onChange={(event) => {
                  setDate(event.target.value);
                  setTime("");
                  setAvailability(null);
                  setSubmitError("");
                }}
              />
              {date && !availability && <p role="status">Checking availability…</p>}
              {availability?.error && (
                <div className="inline-empty">
                  <p className="error" role="alert">{t(availability.error)}</p>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setAvailability(null);
                      setAvailabilityAttempt((n) => n + 1);
                    }}
                  >
                    {t("Try again")}
                  </button>
                </div>
              )}
              {availability?.slots?.length ? (
                <Field label="Proposed time">
                  <select required value={time} disabled={submitting} onChange={(event) => setTime(event.target.value)}>
                    <option value="">Choose a time</option>
                    {availability.slots.map((slot) => (
                      <option key={slot} value={slot}>{slot} {timezoneLabel(timezone)}</option>
                    ))}
                  </select>
                </Field>
              ) : availability?.slots && <p role="status">{availability.reason || "No other times are available on this date."}</p>}
            </>
          )}
          <Field label={reschedule ? "Note (optional)" : "Reason (optional)"}>
            <textarea value={note} maxLength={500} rows={2} disabled={submitting} onChange={(event) => setNote(event.target.value)} />
          </Field>
          {submitError && <p className="error" role="alert">{t(submitError)}</p>}
          <div>
            <Button type="submit" disabled={submitting || (reschedule && !time)}>
              {submitting ? "Sending…" : "Send change request"}
            </Button>
          </div>
        </form>
      )}
    </>,
  );
}

const changeStatusText = {
  pending: "Your change request is awaiting studio review. Your booking has not changed.",
  approved: "The studio approved your change request.",
  declined: "The studio declined your change request. Your booking has not changed.",
  closed: "This change request was closed because the booking is no longer active.",
};

export default function PublicBooking({ token }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api("/booking/" + token, undefined, "GET", controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setData(next);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [token, attempt]);
  useEffect(() => {
    const brand = data?.settings?.businessName || "byriendiaa";
    document.title = `${t("Your booking request")} | ${brand}`;
  }, [data?.settings?.businessName]);
  if (!data)
    return localize(
      <main className="public-invoice">
        <Logo name="byriendiaa" />
        <section className="panel padded">
          {error ? (
            <>
              <h1>We couldn’t load your booking.</h1>
              <p className="error" role="alert">{t(error)}</p>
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
            </>
          ) : (
            <p role="status">Loading your private booking status…</p>
          )}
        </section>
      </main>,
    );
  const { booking: b, settings: s, changeRequest, canRequestChange, today } = data;
  return localize(
    <main className="public-invoice">
      <Logo name={s.businessName} />
      <section className="panel padded">
        <h1>Your booking request</h1>
        <Badge status={b.status} />
        <h2>{b.service_name}</h2>
        <p>
          {dateLabel(b.date, { year: "numeric" })} · {b.time}{" "}
          {timezoneLabel(s.timezone)}
        </p>
        <p>
          {money(b.price, s.currency)} · {durationLabel(b.duration)} ·{" "}
          {b.party_size || 1}{" "}
          {t((b.party_size || 1) === 1 ? "person" : "people")}
        </p>
        <p>Reference: {b.id}</p>
        <p>
          {b.status === "pending"
            ? bookingMessage("pendingStatus")
            : b.status === "cancelled"
              ? "This request is cancelled or expired. Contact the studio before submitting a new request."
              : b.status === "confirmed"
                ? "Your appointment is confirmed by the studio."
                : "Appointment completed."}
        </p>
        {b.status === "pending" && <p>{bookingMessage("bookingConfirmation")}</p>}
        <p>
          To correct other details, contact the studio using this reference.
          Keep this link private.
        </p>
        {validWhatsApp(s.phone) && (
          <a
            className="button"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(messageText("Hi {studio}, about booking {ref} for {service} on {date} at {time} {zone}: I need help with my request.", { studio: s.businessName, ref: b.id, service: t(b.service_name), date: b.date, time: b.time, zone: timezoneLabel(s.timezone) }))}`}
          >
            Contact studio <MessageCircle size={16} aria-hidden="true" />
          </a>
        )}
      </section>
      {(changeRequest || canRequestChange) && (
        <section className="panel padded booking-change-panel" aria-labelledby="booking-change-title">
          <h2 id="booking-change-title">Change your booking</h2>
          {changeRequest && (
            <div className="booking-change-review" role="status">
              <p><strong>{changeRequest.kind === "cancel" ? "Cancellation request" : "Reschedule request"}</strong></p>
              {changeRequest.proposed_date && (
                <p>{dateLabel(changeRequest.proposed_date, { year: "numeric" })} · {changeRequest.proposed_time} {timezoneLabel(s.timezone)}</p>
              )}
              <p>{changeStatusText[changeRequest.status]}</p>
            </div>
          )}
          {canRequestChange && (
            <>
              <p>Changes take effect only after the studio approves your request.</p>
              <BookingChangeForm
                key={token}
                token={token}
                booking={b}
                today={today}
                timezone={s.timezone}
                onRequested={(request) => setData((current) => ({ ...current, canRequestChange: false, changeRequest: request }))}
              />
            </>
          )}
        </section>
      )}
      <a className="button secondary" href={`/${clientLanguageQuery}#services`}>
        Book again / browse services
      </a>
    </main>,
  );
}
