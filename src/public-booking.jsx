import React, { useEffect, useState } from "react";
import { MessageCircle } from "./icons.jsx";
import { bookingMessage, clientLanguageQuery, clientLocale, LanguagePicker, localize, t } from "./i18n.jsx";
import { api, Badge, Button, dateLabel, indonesianDateLabel, durationLabel, Field, Logo, messageText, money, timezoneLabel, validWhatsApp, whatsapp } from "./ui-shared.jsx";

const copy = (en, id) => clientLocale === "id-ID" ? id : en;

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
      <main className="public-invoice public-booking-page">
        <Logo name="byriendiaa" />
        <section className="panel padded public-dossier-empty">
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
    <main className="public-invoice public-booking-page">
      <header className="public-dossier-bar">
        <Logo name={s.businessName} />
        <LanguagePicker />
      </header>
      <section className="panel padded booking-dossier">
        <div className="booking-dossier-head">
          <h1>{b.status === "confirmed" || b.status === "completed" ? "Your booking" : "Your booking request"}</h1>
          <Badge status={b.status} />
        </div>
        <h2 className="booking-dossier-service">{b.service_name}</h2>
        {b.status === "pending" && !data.paymentStatus && (
          <p className="booking-dossier-next-step">
            <strong>{copy(
              "Wait for Rien to check availability and send the final quote before paying.",
              "Tunggu Rien memeriksa jadwal dan mengirim harga akhir sebelum membayar.",
            )}</strong>{" "}
            {copy("A request does not reserve a slot.", "Pengajuan tidak mengamankan jadwal.")}
          </p>
        )}
        <dl className="booking-dossier-grid">
          <div>
            <dt>{copy("Schedule", "Jadwal")}</dt>
            <dd>
              {dateLabel(b.date, { year: "numeric" })} · {b.time}{" "}
              {timezoneLabel(s.timezone)}
            </dd>
          </div>
          <div>
            <dt>{copy("Duration & party", "Durasi & jumlah")}</dt>
            <dd>
              {durationLabel(b.duration)} · {b.party_size || 1}{" "}
              {t((b.party_size || 1) === 1 ? "person" : "people")}
            </dd>
          </div>
          <div>
            <dt>{copy("Package estimate", "Estimasi paket")}</dt>
            <dd>{money(b.price, s.currency)}</dd>
          </div>
          <div>
            <dt>{copy("Payment & transport", "Pembayaran & transport")}</dt>
            <dd>
              {data.paymentStatus ? copy("Check your private invoice for payment details.","Lihat rincian pembayaran di tagihan privat Anda.") : b.status === "pending" ? (
                <>
                  {bookingMessage("bookingConfirmation")}{" "}
                  {copy(
                    "Pay the balance no later than seven days before the appointment.",
                    "Pelunasan maksimal H-7.",
                  )}{" "}
                  {bookingMessage("termsTransport")}
                </>
              ) : b.status === "cancelled" ? copy(
                "This booking is cancelled or expired. Please do not make a payment.",
                "Pemesanan ini dibatalkan atau kedaluwarsa. Mohon tidak melakukan pembayaran.",
              ) : b.status === "confirmed" ? copy(
                "A 50% deposit confirms the slot; pay the balance by seven days before. Appointments seven days away or sooner require full payment. Transport is quoted separately.",
                "DP 50% mengonfirmasi jadwal, pelunasan maksimal H-7. Mulai H-7 pembayaran wajib lunas. Transport dihitung terpisah.",
              ) : copy(
                "50% deposit confirms the slot. Transport is quoted separately.",
                "DP 50% mengamankan jadwal. Transportasi dihitung terpisah.",
              )}
            </dd>
          </div>
          <div>
            <dt>{copy("Location", "Lokasi")}</dt>
            <dd>
              {copy(
                "On-location or Studio (confirm details with Rien using your reference)",
                "Ke lokasi atau Studio (konfirmasi detail dengan Rien menggunakan referensi)",
              )}
            </dd>
          </div>
          <div>
            <dt>{copy("Reference", "Referensi")}</dt>
            <dd className="booking-dossier-ref">{b.id}</dd>
          </div>
        </dl>
        <div className="booking-dossier-status">
          <p>
            {b.status === "pending"
              ? data.paymentStatus === "review" ? copy("Rien is checking your transfer. Please do not pay again.","Rien sedang memeriksa transfer Anda. Jangan membayar ulang.")
                : data.paymentStatus === "received" ? copy("Payment recorded. Your appointment is not yet confirmed.","Pembayaran tercatat. Jadwal Anda belum dikonfirmasi.")
                  : bookingMessage("pendingStatus")
              : b.status === "cancelled"
                ? "This request is cancelled or expired. Contact the studio before submitting a new request."
                : b.status === "confirmed"
                  ? "Your appointment is confirmed by the studio."
                  : "Appointment completed."}
          </p>
          <p className="muted">
            To correct other details, contact the studio using this reference.
            Keep this link private.
          </p>
        </div>
        {validWhatsApp(s.phone) && (
          <div className="booking-dossier-actions">
            <a
              className="button"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(messageText("Hi {studio}, about booking {ref} for {service} on {date} at {time} {zone}: I need help with my request.", { studio: s.businessName, ref: b.id, service: t(b.service_name), date: clientLocale === "id-ID" ? indonesianDateLabel(b.date) : b.date, time: b.time, zone: timezoneLabel(s.timezone) }))}`}
            >
              Contact studio <MessageCircle size={16} aria-hidden="true" />
            </a>
          </div>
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
              <p className="muted small-copy">Changes take effect only after the studio approves your request.</p>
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
      <div className="public-dossier-footer">
        <a className="button secondary" href={`/${clientLanguageQuery}#services`}>
          Book again / browse services
        </a>
      </div>
    </main>,
  );
}
