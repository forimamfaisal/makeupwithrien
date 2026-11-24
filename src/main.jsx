import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, ArrowRight, MapPin, Check, Menu, ReceiptText, Flower2, Download, MessageCircle, LockKeyhole } from "lucide-react";
import "./motion.css";
import { bookingMessage, clientLanguageQuery, localize, LanguagePicker, setInterfaceLanguage, t } from "./i18n.jsx";
import { bookingPolicy, currentBookingNote, engagementCategory, packageExclusions, rienCatalog } from "../shared/catalog.js";
import { api, money, dateLabel, timezoneLabel, durationLabel, whatsapp, validWhatsApp, messageText, Logo, Button, Badge, Empty, Field, fromTrigger, Modal, variantLabel } from "./ui-shared.jsx";
import { addDays } from "../shared/studio-time.js";
import { InvoicePaper } from "./invoice-paper.jsx";
import Portfolio, { Portrait } from "./portfolio.jsx";

const PriceGuide = lazy(() => import("./price-guide.jsx"));
const Studio = lazy(() => import("./studio.jsx"));
const BookingModal = lazy(() => import("./booking.jsx").then(({ BookingModal }) => ({ default: BookingModal })));

function App() {
  useEffect(() => {
    const pointer = () => {
      document.documentElement.dataset.input = "pointer";
    };
    const keyboard = () => {
      document.documentElement.dataset.input = "keyboard";
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      delete document.documentElement.dataset.input;
    };
  }, []);
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const [path, setPath] = useState(location.pathname);
  const restoreClientFocus = useRef(false);
  function navigate(next) {
    restoreClientFocus.current = next === "/" && location.pathname !== "/";
    history.pushState({}, "", next);
    setInterfaceLanguage(next.startsWith("/studio"));
    setPath(next);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const fn = () => {
      restoreClientFocus.current = location.pathname === "/";
      setInterfaceLanguage(location.pathname.startsWith("/studio"));
      setPath(location.pathname);
    };
    window.addEventListener("popstate", fn);
    return () => window.removeEventListener("popstate", fn);
  }, []);
  async function refresh() {
    try {
      setData(await api("/public"));
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    if (!path.startsWith("/pricelists/")) refresh();
  }, []);
  if (path.startsWith("/invoice/"))
    return <PublicInvoice token={path.split("/")[2]} />;
  if (path.startsWith("/booking/"))
    return <PublicBooking token={path.split("/")[2]} />;
  if (path.startsWith("/pricelists/"))
    return (
      <Suspense fallback={<p className="loading" role="status">{t("Opening pricelist…")}</p>}>
        <PriceGuide guide={path.split("/")[2]} />
      </Suspense>
    );
  if (error)
    return localize(
      <div className="loading">
        <Flower2 size={36} />
        <h2>We couldn’t load the studio.</h2>
        <p>{error}</p>
        <Button onClick={() => location.reload()}>Try again</Button>
      </div>,
    );
  if (!data && document.getElementById("catalog-startup")) return null;
  if (!data)
    return localize(
      <div className="loading">
        <Flower2 className="spin" size={36} />
        <p>Making room for a beautiful moment…</p>
      </div>,
    );
  return path.startsWith("/studio") ? (
    <Suspense fallback={<p className="loading" role="status">Opening Studio…</p>}>
      <Studio publicData={data} refreshPublic={refresh} navigate={navigate} />
    </Suspense>
  ) : (
    <Client data={data} navigate={navigate} restoreFocus={restoreClientFocus} />
  );
}

const priceGuides = [
  { key: "bride", title: "The Bride, Engagement and The Family" },
  { key: "graduation", title: "The Graduation", subtitle: "For The Graduate and The Companion" },
  { key: "guest", title: "The Guest" },
  { key: "moment", title: "The Moments" },
];
const guideFor = (category) =>
  ({
    "The Bride": "bride",
    [engagementCategory]: "bride",
    "The Graduate": "graduation",
    "The Companion": "graduation",
    "The Guest": "guest",
    "The Moments": "moment",
  })[category];
function GuideCover({ guide, size }) {
  const cover = `/pricelists/${guide}-cover`;
  return (
    <img
      src={`${cover}.jpg`}
      srcSet={`${cover}-360.jpg 360w, ${cover}.jpg 600w`}
      sizes={`auto, ${size}`}
      alt=""
      width="600"
      height="750"
      loading="lazy"
    />
  );
}
const catalogCategory = (category) =>
  category === "Engagement & Family"
    ? engagementCategory
    : category;
const guideQuotes = {
  "The Bride": ["Hairdo with stylist", "Hijabdo with stylist", "Trial wedding makeup", "Standby fee"],
  [engagementCategory]: ["Overtime or standby fee"],
  "The Graduate": ["Overtime or standby fee"],
  "The Companion": ["Overtime or standby fee"],
  "The Guest": ["Overtime or standby fee"],
  "The Moments": ["Overtime or standby fee"],
};
function Client({ data, navigate, restoreFocus }) {
  const { settings: s, services, today } = data;
  const catalogNote = currentBookingNote(s.bookingNote);
  const [category, setCategory] = useState("All services"),
    [selected, setSelected] = useState(null),
    [menu, setMenu] = useState(false);
  const heading = useRef(null);
  const menuToggle = useRef(null);
  const groups = new Map();
  for (const service of services) {
    const key = catalogCategory(service.category);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(service);
  }
  const categories = [
    "All services",
    ...groups.keys(),
  ];
  useEffect(() => {
    document.title = s.businessName + ": Makeup & moments";
  }, [s.businessName]);
  useEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      heading.current?.focus({ preventScroll: true });
    }
    const id = location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [restoreFocus]);
  function followSection(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const hash = event.currentTarget.hash;
    const section = document.getElementById(hash.slice(1));
    if (!section) return;
    event.preventDefault();
    if (location.hash !== hash) history.pushState({}, "", hash);
    setMenu(false);
    section.scrollIntoView({ block: "start" });
    section.querySelector("h2")?.focus({ preventScroll: true });
  }
  return localize(
    <div className="client-app">
      <header
        onKeyDown={(e) => {
          if (!menu || e.key !== "Escape") return;
          e.preventDefault();
          setMenu(false);
          menuToggle.current?.focus();
        }}
      >
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <div className="top-note">
          A little time for yourself. A look you’ll love.
        </div>
        <div className="client-header container">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
            aria-label="Home"
          >
            <Logo name={s.businessName} />
          </a>
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Toggle navigation"
            aria-expanded={menu}
            aria-controls="booking-navigation"
            ref={menuToggle}
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <nav id="booking-navigation" className={menu ? "open" : ""}>
            <a href="#services" onClick={followSection}>
              Our services
            </a>
            <a href="#the-looks" onClick={followSection}>
              The looks
            </a>
            <a href="#pricelists" onClick={followSection}>
              Pricelists
            </a>
            <a href="#how-it-works" onClick={followSection}>
              The experience
            </a>
            <button className="text-button" onClick={() => navigate("/studio")}>
              Studio login <ArrowUpRight size={15} />
            </button>
            <LanguagePicker className="menu-language" />
          </nav>
          <LanguagePicker className="header-language" />
          <a href="#services" className="button small header-book" onClick={followSection}>
            Book your moment <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="hero-band">
          <div className="hero container">
            <div className="hero-copy">
              <h1 ref={heading} tabIndex={-1}>
                {s.tagline === "Your moment, beautifully made." ? (
                  <>
                    Your moment,
                    <br />
                    <em>beautifully</em> made.
                  </>
                ) : (
                  s.tagline
                )}
              </h1>
              <span className="hero-tagline">A LITTLE GLOW, A LOT OF YOU</span>
              <p>
                Makeup that celebrates you. From life’s biggest days to
                just-because moments, find your look and leave the rest to us.
              </p>
              <div className="hero-actions">
                <a href="#services" className="button" onClick={followSection}>
                  Explore services <ArrowUpRight size={18} />
                </a>
                <a href="#the-looks" className="hero-work-link" onClick={followSection}>Discover the looks <ArrowRight size={17} /></a>
              </div>
              <div className="hero-location">
                <MapPin size={16} />
                <span>{s.location}</span>
              </div>
              <div className="hero-detail">
                <p>
                  Thoughtful artistry.
                  <br />
                  Effortless confidence.
                </p>
              </div>
            </div>
            <figure className="hero-visual">
              <Portrait name="the-bride" alt="Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" hero />
              <figcaption className="hero-caption">
                <p className="image-label">THE ART OF FEELING LIKE YOU</p>
                <p className="visual-note">
                  A beautiful look. <em>An even better feeling.</em>
                </p>
              </figcaption>
            </figure>
          </div>
        </section>
        <section className="promise-strip">
          <div className="container">
            <span>
              <Check size={17} /> Personalized to you
            </span>
            <span>
              <Check size={17} /> Premium products
            </span>
            <span>
              <Check size={17} /> Made for your moment
            </span>
          </div>
        </section>
        <Portfolio />
        <section className="services-section container" id="services">
          <div className="section-heading">
            <div>
              <h2 tabIndex={-1}>
                A look for <em>every occasion.</em>
              </h2>
            </div>
            <p>
              Find your perfect fit. Choose a service,
              <br className="desktop-only" /> pick a time, and we’ll take it
              from there.
            </p>
          </div>
          <div className="filter-row">
            {categories.map((c) => (
              <button
                key={c}
                className={category === c ? "filter active" : "filter"}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
            <span className="currency-note">Prices in {s.currency}</span>
          </div>
          <div className="service-grid">
            {[...groups]
              .filter(([key]) => category === "All services" || key === category)
              .map(([key, variants]) => {
                const service = variants.reduce((lowest, item) =>
                  item.price < lowest.price ? item : lowest,
                );
                const quotes = Object.hasOwn(guideQuotes, key) ? guideQuotes[key] : [];
                const allStock = quotes.length > 0 && variants.every((variant) => rienCatalog.some((item) =>
                  item.category === key && item.name === variant.name && item.description === variant.description,
                ));
                const exclusions = allStock ? t(packageExclusions[key === "The Bride" ? "bridal" : "standard"]) : null;
                const description = t(service.description);
                const rowDescription = exclusions ? description.replace(` ${exclusions} `, " ") : description;
                return (
                  <article className="service-card" key={key}>
                    <div className="service-art">
                      {key === "The Bride" ? (
                        <Portrait name="the-bride" alt="Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" />
                      ) : guideFor(key) ? (
                        <GuideCover guide={guideFor(key)} size="(max-width: 960px) 46vw, 360px" />
                      ) : (
                        <span>{key}</span>
                      )}
                    </div>
                    <div className="service-content">
                      <h3>{key}</h3>
                      <ul className="service-variants">
                        {variants.map((item) => (
                          <li key={item.id}>
                            <div className="service-variant-summary">
                              <span>{variantLabel(item)}</span>
                              <span>
                                {money(item.price, s.currency)}
                                <small>{durationLabel(item.duration)}</small>
                              </span>
                            </div>
                            {item.id === service.id && rowDescription && (
                              <p className="service-variant-description">{rowDescription}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                      {quotes.length > 0 && (
                        <div className="service-quotes">
                          <strong>{bookingMessage("quote")}</strong>
                          <ul>{quotes.map((item) => <li key={item}>{item}</li>)}</ul>
                          {exclusions && <p>{exclusions}</p>}
                        </div>
                      )}
                      <div className="service-bottom">
                        <strong>
                          <small>{t("From")} </small>
                          {money(service.price, s.currency)}
                        </strong>
                        <button
                          className="button secondary small"
                          onClick={fromTrigger(() => setSelected(service))}
                          aria-label={messageText("Check dates for {service}", {
                            service: key,
                          })}
                        >
                          Check dates
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
          </div>
          <p className="booking-note">
            {bookingMessage("policy")}
            {catalogNote && catalogNote !== bookingPolicy && (
              <>
                <br />
                {catalogNote}
              </>
            )}
          </p>
        </section>

        <section className="container pricelist-section" id="pricelists">
          <div className="section-heading">
            <div>
              <h2 tabIndex={-1}>{t("Rien’s pricelists.")}</h2>
            </div>
            <p>
              {t(
                "Read Rien’s packages, preparation guide and booking terms here, or download the original PDFs.",
              )}
            </p>
          </div>
          <div className="pricelist-grid">
            {priceGuides.map((guide) => (
              <article className="pricelist-card" key={guide.key}>
                <GuideCover guide={guide.key} size="(max-width: 640px) 46vw, 280px" />
                <div>
                  <strong>{guide.title}</strong>
                  {guide.subtitle && <span>{guide.subtitle}</span>}
                  <a href={`/pricelists/${guide.key}${clientLanguageQuery}`} aria-label={`${t("Read pricelist")}: ${guide.title}`}>
                    {t("Read pricelist")} <ArrowRight size={16} aria-hidden="true" />
                  </a>
                  <a href={`/pricelists/${guide.key}.pdf`} download aria-label={`${t("Download PDF")}: ${guide.title}`}>
                    {t("Download PDF")} <Download size={16} aria-hidden="true" />
                  </a>
                </div>
              </article>
            ))}
          </div>
          <p className="booking-note">
            {bookingMessage("policy")}
          </p>
        </section>
        <section className="experience-section" id="how-it-works">
          <div className="container">
            <div className="experience-intro">
              <h2 tabIndex={-1}>
                Your next glow,
                <br />
                <em>in three little steps.</em>
              </h2>
              <p>
                We believe booking your makeup should feel as good as the
                finished look.
              </p>
            </div>
            <div className="steps">
              {[
                [
                  "01",
                  "Find your look",
                  "Explore the menu and choose the service that feels right for your occasion.",
                ],
                [
                  "02",
                  "Make it a date",
                  "See live availability and request the time that works for you.",
                ],
                [
                  "03",
                  "Leave it to us",
                  "We’ll confirm your appointment. All you need to do is look forward to it.",
                ],
              ].map(([n, title, copy]) => (
                <div className="step" key={n}>
                  <span>{n}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="container recent-bookings">
          <h2>Your recent requests on this device</h2>
          <p className="muted">
            Keep your private status link to check your booking or request a
            change.
          </p>
          {(() => {
            try {
              return JSON.parse(
                localStorage.getItem("rien-bookings") || "[]",
              ).map((b) => (
                <a
                  className="button secondary small"
                  key={b.token}
                  href={"/booking/" + b.token + clientLanguageQuery}
                >
                  {b.service} · {dateLabel(b.date)} · {b.id}
                </a>
              ));
            } catch {
              return null;
            }
          })()}
        </section>
        <section className="contact-band container">
          <div>
            <h2>Something special in mind?</h2>
            <p>
              Let’s talk about your day, your vision, and your perfect look.
            </p>
          </div>
          {validWhatsApp(s.phone) ? (
            <a
              className="button secondary"
              href={"https://wa.me/" + whatsapp(s.phone)}
              target="_blank"
              rel="noreferrer"
            >
              Let’s chat <MessageCircle size={17} />
            </a>
          ) : (
            <a href="#services" className="button secondary" onClick={followSection}>
              Find your service <ArrowUpRight size={17} />
            </a>
          )}
        </section>
      </main>
      <footer className="footer-band">
        <div className="client-footer container">
          <Logo name={s.businessName} />
          <span>Made with care. Worn with confidence.</span>
          <a
            href="/studio"
            onClick={(e) => {
              e.preventDefault();
              navigate("/studio");
            }}
          >
            Studio login <LockKeyhole size={13} />
          </a>
        </div>
      </footer>
      {selected && (
        <Suspense fallback={
          <Modal title={t("Checking availability…")} onClose={() => setSelected(null)} />
        }>
          <BookingModal
            service={selected}
            variants={groups.get(catalogCategory(selected.category))}
            settings={s}
            today={today}
            onClose={() => setSelected(null)}
          />
        </Suspense>
      )}
    </div>,
  );
}

function PublicInvoice({ token }) {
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
          <a className="button secondary no-print" href="/#services">
            Book again / browse services <ArrowRight size={16} />
          </a>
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

function BookingChangeForm({ token, booking, today, timezone, onRequested }) {
  const [kind, setKind] = useState(""),
    [date, setDate] = useState(booking.date),
    [time, setTime] = useState(""),
    [note, setNote] = useState(""),
    [availability, setAvailability] = useState(null),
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
  }, [token, kind, date]);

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
              {availability?.error && <p role="alert">{availability.error}</p>}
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
          {submitError && <p role="alert">{submitError}</p>}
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

function PublicBooking({ token }) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    api("/booking/" + token)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);
  if (!data)
    return localize(
      <main className="public-invoice">
        <p>{error || "Loading your private booking status…"}</p>
        <a href="/">Back to services</a>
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
            Contact studio <MessageCircle size={16} />
          </a>
        )}
      </section>
      {(changeRequest || canRequestChange) && (
        <section className="panel padded booking-change-panel" aria-labelledby="booking-change-title">
          <h2 id="booking-change-title">Change your booking</h2>
          {changeRequest && (
            <div role="status">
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
      <a className="button secondary" href="/#services">
        Book again / browse services
      </a>
    </main>,
  );
}
setInterfaceLanguage(location.pathname.startsWith("/studio"));
createRoot(document.getElementById("root")).render(<App />);
