import React, { useState, useEffect, useRef, useId } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  CalendarDays,
  Clock3,
  MapPin,
  Check,
  Plus,
  X,
  Menu,
  LayoutDashboard,
  ReceiptText,
  SlidersHorizontal,
  Flower2,
  LogOut,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Download,
  Copy,
  MessageCircle,
  Search,
  CircleDollarSign,
  Users,
  LockKeyhole,
  ExternalLink,
  Settings2,
  Sparkles,
  Pencil,
} from "lucide-react";
import "./motion.css";
import {
  bookingMessage,
  clientBookingMessage,
  clientText,
  localize,
  LanguagePicker,
  clientLocale,
  setInterfaceLanguage,
  t,
} from "./i18n.jsx";
import { parseWholeMoney } from "./money.js";
import { getStored, setStored } from "./storage.js";
import { bookingPolicy, currentBookingNote } from "../shared/catalog.js";
import { addDays, DEFAULT_STUDIO_TIMEZONE, todayAtStudio } from "../shared/studio-time.js";

async function api(path, body, method = "POST") {
  const r = await fetch(
    "/api" + path,
    body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok)
    throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
const money = (value, currency = "IDR") =>
  new Intl.NumberFormat(currency === "IDR" ? "id-ID" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  })
    .format(value)
    .replace("IDR", "Rp");
const dateLabel = (date, options = {}) =>
  new Date(date + "T12:00:00").toLocaleDateString(clientLocale, {
    day: "numeric",
    month: "short",
    ...options,
  });
const timezoneLabel = (timezone = DEFAULT_STUDIO_TIMEZONE) =>
  ({
    "Asia/Makassar": "WITA (Makassar)",
    "Asia/Jakarta": "WIB (Jakarta)",
    "Asia/Jayapura": "WIT (Jayapura)",
  })[timezone] || timezone.replaceAll("_", " ");
const durationLabel = (n) =>
  clientLocale === "id-ID"
    ? `${Math.floor(n / 60) ? Math.floor(n / 60) + " jam " : ""}${n % 60 ? (n % 60) + " menit" : ""}`
    : n % 60
      ? `${Math.floor(n / 60) ? Math.floor(n / 60) + " hr " : ""}${n % 60} min`
      : `${n / 60} hr`;
const emptyInvoice = (today) => ({
  client: "",
  phone: "",
  email: "",
  description: "",
  amount: "",
  paid: "0",
  date: today,
  due: addDays(today, 7),
});
const whatsapp = (phone) => {
  const p = phone.replace(/[^0-9]/g, "");
  return p.startsWith("0") ? "62" + p.slice(1) : p;
};
const validWhatsApp = (phone) => /^[1-9]\d{6,14}$/.test(whatsapp(phone || ""));
const messageText = (template, values, translate = t) =>
  translate(template).replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
function calendarLink(booking, settings) {
  const start = new Date(`${booking.date}T${booking.time}:00Z`);
  const end = new Date(start.getTime() + booking.duration * 60000);
  const format = (date) => date.toISOString().replace(/[-:]/g, "").slice(0, 15);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${booking.service_name} · ${booking.name}`,
    dates: `${format(start)}/${format(end)}`,
    ctz: settings.timezone,
    details: `Booking ${booking.id}\nClient: ${booking.name}\nPhone: ${booking.phone}\n${booking.email ? "Email: " + booking.email + "\n" : ""}${booking.notes || ""}\n\nAdded from ${settings.businessName}. Changes and cancellations do not sync automatically.`,
    location: booking.address || booking.maps_url || settings.location,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

function Logo({ name, light = false }) {
  return (
    <span className={"logo " + (light ? "light" : "")}>
      <span className="logo-mark">
        <Flower2 size={26} strokeWidth={1.3} />
      </span>
      <span>
        {name || "Makeup with Rien"}
        <small>MAKEUP & MOMENTS</small>
      </span>
    </span>
  );
}
function Button({ children, secondary, className = "", ...props }) {
  return (
    <button
      className={`${secondary ? "button secondary" : "button"} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
function Field({ label, children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children || <input {...props} />}
    </label>
  );
}
function MoneyField({ value, onChange, currency = "IDR", ...props }) {
  const inputRef = useRef(null);
  const [entryError, setEntryError] = useState("");
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState("");
  useEffect(() => {
    if (String(value) !== parseWholeMoney(draft, currency)) {
      setDraft(String(value));
      setEntryError("");
      inputRef.current?.setCustomValidity("");
    }
  }, [value, currency]);
  return (
    <div className="money-field">
      <Field
        ref={inputRef}
        {...props}
        type="text"
        inputMode="numeric"
        value={
          editing
            ? draft
            : value === ""
              ? ""
              : new Intl.NumberFormat(
                  currency === "IDR" ? "id-ID" : "en-US",
                ).format(Number(value))
        }
        onFocus={() => {
          if (!editing) setDraft(String(value));
          setEditing(true);
        }}
        onBlur={() => {
          if (!entryError) setEditing(false);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const parsed = parseWholeMoney(e.target.value, currency);
          const error =
            parsed === null
              ? `Enter whole ${currency} only (${currency === "IDR" ? "150.000 or Rp 150.000,00" : "150,000 or 150,000.00"}). Fractional amounts are not supported.`
              : "";
          e.target.setCustomValidity(error);
          setEntryError(error);
          if (parsed !== null) onChange({ target: { value: parsed } });
        }}
      />
      {entryError && (
        <p className="error small-copy" role="alert">
          {entryError}
        </p>
      )}
    </div>
  );
}
function Badge({ status }) {
  const labels = {
    pending: "Awaiting confirmation",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    paid: "Paid",
    partial: "Part paid",
    "part-paid": "Part paid",
    unpaid: "Unpaid",
  };
  return (
    <span className={"status " + (status === "part-paid" ? "partial" : status)}>
      {t(labels[status] || status)}
    </span>
  );
}
function Empty({ icon: Icon = CalendarDays, title, description, action }) {
  return (
    <div className="empty">
      <Icon size={30} strokeWidth={1.2} />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
function Modal({ children, title, onClose, wide = false }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const headingId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [title]);
  return (
    <dialog
      className={"modal " + (wide ? "wide" : "")}
      ref={dialog}
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{t("MAKEUP WITH RIEN · YOUR STUDIO")}</span>
          <h2 id={headingId} ref={heading} tabIndex={-1}>
            {title}
          </h2>
        </div>
        <button
          className="icon-button"
          aria-label={t("Close dialog")}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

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
  function navigate(next) {
    history.pushState({}, "", next);
    setInterfaceLanguage(next.startsWith("/studio"));
    setPath(next);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const fn = () => {
      setInterfaceLanguage(location.pathname.startsWith("/studio"));
      setPath(location.pathname);
    };
    window.addEventListener("popstate", fn);
    return () => window.removeEventListener("popstate", fn);
  }, []);
  async function refresh() {
    try {
      const d = await api("/public");
      setData(d);
      if (!location.pathname.startsWith("/invoice/"))
        document.title = d.settings.businessName + ": Makeup & moments";
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  if (path.startsWith("/invoice/"))
    return <PublicInvoice token={path.split("/")[2]} />;
  if (path.startsWith("/booking/"))
    return <PublicBooking token={path.split("/")[2]} />;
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
    <Studio publicData={data} refreshPublic={refresh} navigate={navigate} />
  ) : (
    <Client data={data} navigate={navigate} />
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
    "Engagement & Family": "bride",
    "The Graduate": "graduation",
    "The Companion": "graduation",
    "The Guest": "guest",
    "The Moments": "moment",
  })[category];
const categoryLabel = (category) =>
  category === "Engagement & Family"
    ? "Engagement / Mom of Bride / Sister of Bride"
    : category;
const variantLabel = (service) => {
  const prefix = `${service.category} — `;
  return service.name.startsWith(prefix) ? service.name.slice(prefix.length) : service.name;
};
const guideQuotes = {
  "The Bride": ["Hairdo with stylist", "Hijabdo with stylist", "Trial wedding makeup", "Standby fee"],
  "Engagement & Family": ["Overtime or standby fee"],
  "The Graduate": ["Overtime or standby fee"],
  "The Companion": ["Overtime or standby fee"],
  "The Guest": ["Overtime or standby fee"],
  "The Moments": ["Overtime or standby fee"],
};
function Client({ data, navigate }) {
  const { settings: s, services, today } = data;
  const catalogNote = currentBookingNote(s.bookingNote);
  const [category, setCategory] = useState("All services"),
    [selected, setSelected] = useState(null),
    [menu, setMenu] = useState(false);
  const menuToggle = useRef(null);
  const groups = new Map();
  for (const service of services) {
    if (!groups.has(service.category)) groups.set(service.category, []);
    groups.get(service.category).push(service);
  }
  const categories = [
    "All services",
    ...groups.keys(),
  ];
  useEffect(() => {
    if (location.hash === "#services")
      document.getElementById("services")?.scrollIntoView({ block: "start" });
  }, []);
  return localize(
    <div className="client-app">
      <div className="top-note">
        A little time for yourself. A look you’ll love.
      </div>
      <header
        className="client-header container"
        onKeyDown={(e) => {
          if (!menu || e.key !== "Escape") return;
          e.preventDefault();
          setMenu(false);
          menuToggle.current?.focus();
        }}
      >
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
        <nav id="booking-navigation" className={menu ? "open" : ""}>
          <a href="#services" onClick={() => setMenu(false)}>
            Our services
          </a>
          <a href="#pricelists" onClick={() => setMenu(false)}>
            Pricelists
          </a>
          <a href="#how-it-works" onClick={() => setMenu(false)}>
            The experience
          </a>
          <button className="text-button" onClick={() => navigate("/studio")}>
            Studio login <ArrowUpRight size={15} />
          </button>
          <LanguagePicker className="menu-language" />
        </nav>
        <LanguagePicker className="header-language" />
        <a href="#services" className="button small header-book">
          Book your moment <ArrowUpRight size={16} />
        </a>
        <button
          className="icon-button mobile-menu"
          aria-label="Toggle navigation"
          aria-expanded={menu}
          aria-controls="booking-navigation"
          ref={menuToggle}
          onClick={() => setMenu(!menu)}
        >
          <Menu />
        </button>
      </header>
      <main>
        <section className="hero-band">
          <div className="hero container">
            <div className="hero-copy">
              <h1>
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
              <a href="#services" className="button">
                Explore services <ArrowUpRight size={18} />
              </a>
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
              <img
                className="hero-image"
                src="/beauty-hero.jpg"
                alt="Bridal makeup by Rien, from her own pricelist"
                width="1000"
                height="1041"
                fetchPriority="high"
              />
              <figcaption className="hero-caption">
                <p className="image-label">THE ART OF FEELING LIKE YOU</p>
                <p className="visual-note">
                  A beautiful look. <em>An even better feeling.</em>
                </p>
                <p className="image-label">YOUR BEAUTY, NEVER A FORMULA</p>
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
        <section className="services-section container" id="services">
          <div className="section-heading">
            <div>
              <span className="eyebrow">THE SERVICE MENU</span>
              <h2>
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
                {categoryLabel(c)}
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
                return (
                  <article className="service-card" key={key}>
                    <div className="service-art">
                      {guideFor(key) ? (
                        <img
                          src={`/pricelists/${guideFor(key)}-cover.jpg`}
                          alt=""
                          loading="lazy"
                          width="600"
                          height="750"
                        />
                      ) : (
                        <span>{categoryLabel(key)}</span>
                      )}
                    </div>
                    <div className="service-content">
                      <h3>{categoryLabel(key)}</h3>
                      <p>{service.description}</p>
                      <ul className="service-variants">
                        {variants.map((item) => (
                          <li key={item.id}>
                            <span>{variantLabel(item)}</span>
                            <span>
                              {money(item.price, s.currency)}
                              <small>{durationLabel(item.duration)}</small>
                            </span>
                          </li>
                        ))}
                      </ul>
                      {quotes.length > 0 && (
                        <div className="service-quotes">
                          <strong>{bookingMessage("quote")}</strong>
                          <ul>{quotes.map((item) => <li key={item}>{item}</li>)}</ul>
                          {key !== "The Bride" && <p>{bookingMessage("excludes")}</p>}
                        </div>
                      )}
                      <div className="service-bottom">
                        <strong>
                          <small>{t("From")} </small>
                          {money(service.price, s.currency)}
                        </strong>
                        <button
                          className="button secondary small"
                          onClick={() => setSelected(service)}
                          aria-label={messageText("Check dates for {service}", {
                            service: categoryLabel(key),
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
              <span className="eyebrow">BY RIEN</span>
              <h2>{t("Rien’s pricelists.")}</h2>
            </div>
            <p>
              {t(
                "Explore every package, preparation guide and booking term in Rien’s own designs.",
              )}
            </p>
          </div>
          <div className="pricelist-grid">
            {priceGuides.map((guide) => (
              <a
                className="pricelist-card"
                key={guide.key}
                href={"/pricelists/" + guide.key + ".pdf"}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={"/pricelists/" + guide.key + "-cover.jpg"}
                  alt={guide.title}
                  width="600"
                  height="750"
                  loading="lazy"
                />
                <div>
                  <strong>{guide.title}</strong>
                  {guide.subtitle && <span>{guide.subtitle}</span>}
                  <span>
                    {t("Open pricelist PDF")} <ArrowUpRight size={16} />
                  </span>
                </div>
              </a>
            ))}
          </div>
          <p className="booking-note">
            {bookingMessage("policy")}
          </p>
        </section>
        <section className="experience-section" id="how-it-works">
          <div className="container">
            <div className="experience-intro">
              <span className="eyebrow">
                LESS PLANNING. MORE LOOKING FORWARD.
              </span>
              <h2>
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
            Keep your private status link to check a request or contact the
            studio about changes.
          </p>
          {(() => {
            try {
              return JSON.parse(
                localStorage.getItem("rien-bookings") || "[]",
              ).map((b) => (
                <a
                  className="button secondary small"
                  key={b.token}
                  href={"/booking/" + b.token}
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
            <a href="#services" className="button secondary">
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
        <BookingModal
          service={selected}
          variants={services.filter(
            (item) => item.category === selected.category,
          )}
          settings={s}
          today={today}
          onClose={() => setSelected(null)}
        />
      )}
    </div>,
  );
}

function BookingModal({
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
  const [details, setDetails] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    patokan: "",
    maps_url: "",
    notes: "",
  });
  const partyCount = /^\d+$/.test(partySize) ? Number(partySize) : 1;
  const inquiry =
    partySize === "5+" || (partyCount > 1 && service.duration !== 120);
  const groupQuery =
    "&party_size=" + partyCount + "&ready_by=" + encodeURIComponent(readyBy);
  const requestKey = `${service.id}:${groupQuery}:${availabilityAttempt}`;
  const weekKey = `${weekStart}:${requestKey}`;
  const dateKey = `${date}:${requestKey}:${dateAttempt}`;
  const weekResult = weekAvailability?.key === weekKey ? weekAvailability : null;
  const dateResult = dateAvailability?.key === dateKey ? dateAvailability : null;
  const slots = dateResult?.slots ?? [];
  const time = selection?.key === dateKey && slots.includes(selection.time)
    ? selection.time
    : "";
  const chooseDate = (next) => {
    if (next === date) return;
    setSelection(null);
    setError("");
    startDateAttempt((n) => n + 1);
    setDate(next);
  };
  const retryAvailability = () => setAvailabilityAttempt((n) => n + 1);
  useEffect(() => {
    if (inquiry) return;
    let active = true;
    Promise.all(
      Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map(
        async (d) => [
          d,
          (
            await api(
              `/availability?service=${service.id}&date=${d}${groupQuery}`,
            )
          ).slots.length,
        ],
      ),
    )
      .then(
        (rows) => {
          if (active) setWeekAvailability({ key: weekKey, days: Object.fromEntries(rows) });
        },
        () => {
          if (active) setWeekAvailability({ key: weekKey, failed: true });
        },
      );
    return () => {
      active = false;
    };
  }, [weekKey, inquiry]);
  useEffect(() => {
    if (inquiry) return;
    let active = true;
    api(`/availability?service=${service.id}&date=${date}${groupQuery}`)
      .then(
        (response) => {
          if (active) setDateAvailability({ key: dateKey, ...response });
        },
        () => {
          if (active) setDateAvailability({ key: dateKey, failed: true });
        },
      );
    return () => {
      active = false;
    };
  }, [dateKey, inquiry]);
  async function submit(e) {
    e.preventDefault();
    if (!ownerMode && !details.address.trim() && !details.maps_url.trim()) {
      setError("");
      setLocationError({ message: "Enter a makeup address or a Google Maps link." });
      return;
    }
    setBusy(true);
    setError("");
    setLocationError(null);
    try {
      const result = await api("/bookings", {
        service_id: service.id,
        quoted_price: service.price * partyCount,
        party_size: partyCount,
        ready_by: partyCount > 1 ? readyBy : "",
        date,
        time,
        ...details,
      });
      setResult(result);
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
                ...saved,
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
        const latest = await api("/public");
        const updated = latest.services.find((item) => item.id === service.id);
        if (updated) setService(updated);
      }
      if (e.message.includes("no longer")) {
        setStep(0);
        retryAvailability();
      }
    } finally {
      setBusy(false);
    }
  }
  if (result && ownerMode)
    return (
      <Modal title="Booking saved." onClose={onClose}>
        <p>{bookingMessage("ownerBookingSaved")}</p>
        <p>{bookingMessage("bookingConfirmation")}</p>
        <Button onClick={onClose}>
          Return to bookings <ArrowUpRight size={16} />
        </Button>
      </Modal>
    );
  if (result)
    return localize(
      <Modal title="Request received, not confirmed yet." onClose={onClose}>
        <div key="booking-receipt" className="booking-success">
          <span className="success-icon">
            <Clock3 size={32} />
          </span>
          <p>{bookingMessage("requestReceived", { name: details.name.split(" ")[0] })}</p>
          <div className="summary-box">
            <strong>{service.name}</strong>
            <span>
              {dateLabel(date, { weekday: "long", year: "numeric" })} · {time}{" "}
              {timezoneLabel(s.timezone)}
            </span>
            <span>
              {money(service.price * partyCount, s.currency)} ·{" "}
              {durationLabel(service.duration * partyCount)}
            </span>
            <small>Reference: {result.id}</small>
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
          {validWhatsApp(s.phone) && (
            <a
              className="button full"
              href={`https://wa.me/${whatsapp(s.phone)}?text=${encodeURIComponent(bookingMessage("quoteRequest", { studio: s.businessName, service: t(service.name), date, time, zone: timezoneLabel(s.timezone), name: details.name, ref: result.id }))}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={18} /> Optional: message the studio
            </a>
          )}
          <Button secondary onClick={onClose} className="full">
            Back to services
          </Button>
          <a
            className="button secondary full"
            href={"/booking/" + result.token}
          >
            Save / view booking status
          </a>
          <p className="small-copy muted">
            Keep this private status link. To correct or cancel your request,
            contact the studio with reference {result.id}; do not submit a
            duplicate request.
          </p>
        </div>
      </Modal>,
    );
  return localize(
    <Modal
      title={
        step === 0
          ? "Choose a date to request."
          : "Your details for the request."
      }
      onClose={onClose}
    >
      <div className="booking-service">
        <CalendarDays size={23} aria-hidden="true" />
        <div>
          <strong>{service.name}</strong>
          <span>
            {durationLabel(service.duration * partyCount)} ·{" "}
            {money(service.price * partyCount, s.currency)}
          </span>
        </div>
        <span className="step-indicator">{step + 1} / 2</span>
      </div>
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
      <p className="small-copy">{service.description}</p>
      <Field label="How many people?">
        <select
          value={partySize}
          onChange={(e) => {
            setPartySize(e.target.value);
            setSelection(null);
            setError("");
            if (e.target.value === "1") setReadyBy("");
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
              : "One artist. Two hours per person, back to back."}
          </strong>
          <p>
            {inquiry
              ? "Contact Rien to agree on the exact headcount, package and schedule."
              : "The total shown covers everyone in the same package. Transport is quoted separately."}
          </p>
          <Field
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
          />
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
      <form
        key={step}
        id="booking-request"
        data-step={step}
        hidden={inquiry}
        onSubmit={
          step === 0
            ? (e) => {
                e.preventDefault();
                if (time) setStep(1);
              }
            : submit
        }
      >
        {step === 0 ? (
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
                <ChevronLeft size={16} /> Earlier dates
              </button>
              <button
                type="button"
                className="text-button"
                disabled={weekStart >= addDays(today, 84)}
                onClick={() => setWeekStart(addDays(weekStart, 7))}
              >
                Later dates <ChevronRight size={16} />
              </button>
            </div>
            <div className="date-grid">
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map(
                (d) => {
                  const open = d === date
                    ? dateResult?.slots?.length
                    : weekResult?.days?.[d];
                  const status = open === undefined ? "" : open ? "Open" : "No slots";
                  const failed = d === date ? dateResult?.failed : weekResult?.failed;
                  const label = dateLabel(d, { weekday: "long", year: "numeric" });
                  return (
                    <button
                      type="button"
                      key={d}
                      className={"date-button " + (d === date ? "selected" : "")}
                      onClick={() => chooseDate(d)}
                      aria-pressed={d === date}
                      aria-label={status ? `${label}, ${t(status)}` : label}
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
              <p className="muted" role="status">Checking availability…</p>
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
                {dateResult.reason ||
                  "No times available on this date. Try another day."}
              </div>
            )}
            <p className="muted small-copy">
              Times shown in {timezoneLabel(s.timezone)}. {bookingMessage("bookingConfirmation")}
            </p>
          </>
        ) : (
          <>
            <div className="selected-date">
              <CalendarDays size={17} /> {bookingMessage("selectedDate", {
                date: dateLabel(date, { weekday: "short" }),
                time,
                zone: timezoneLabel(s.timezone),
              })}
              <button
                type="button"
                className="text-button"
                onClick={() => setStep(0)}
              >
                Change
              </button>
            </div>
            <div className="form-grid">
              <Field
                label={ownerMode ? "Client name" : "Your name"}
                autoComplete="name"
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
                autoComplete="tel"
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
              autoComplete="email"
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
            <BookingTerms />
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
            <p className="muted small-copy">
              By requesting an appointment, you agree to be contacted by the
              studio about your booking. No payment is taken here.
            </p>
            <label className="terms-consent">
              <input type="checkbox" required /> {bookingMessage("termsConsent")}
            </label>
            <p className="small-copy">
              {bookingMessage("bookingConfirmation")}
            </p>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="full"
          disabled={busy || !time || inquiry}
        >
          {busy
            ? "Sending your request…"
            : step === 0
              ? "Continue to your details"
              : "Request appointment"}{" "}
          <ArrowRight size={17} />
        </Button>
      </form>
    </Modal>,
  );
}

function Studio({ publicData, refreshPublic, navigate }) {
  const [auth, setAuth] = useState(null),
    [data, setData] = useState(null),
    [page, setPage] = useState(() =>
      getStored("sessionStorage", "rien-studio-page", "Overview"),
    ),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [invoice, setInvoice] = useState(null),
    [newBooking, setNewBooking] = useState(false),
    [service, setService] = useState(null),
    [viewInvoice, setViewInvoice] = useState(null);
  useEffect(() => {
    setStored("sessionStorage", "rien-studio-page", page);
  }, [page]);
  async function load() {
    try {
      const a = await api("/auth");
      setAuth(a);
      if (a.authenticated) setData(await api("/studio"));
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!auth?.authenticated) return;
    const refresh = () => {
      if (!document.hidden) load();
    };
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [auth?.authenticated]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  async function action(
    path,
    body,
    method = "POST",
    message = "Saved successfully",
    reportError = setError,
  ) {
    try {
      await api(path, body, method);
      await load();
      setToast(message);
      return true;
    } catch (e) {
      reportError(e.message);
      return false;
    }
  }
  async function logout() {
    await api("/logout", {});
    setData(null);
    setAuth({ ...auth, authenticated: false });
  }
  if (!auth || (auth.authenticated && !data))
    return (
      <main className="loading">
        {error ? (
          <>
            <div role="alert">
              <h1>Studio couldn’t load.</h1>
              <p>Check your connection and try again.</p>
            </div>
            <Button
              onClick={() => {
                setError("");
                load();
              }}
            >
              Try again
            </Button>
          </>
        ) : (
          <>
            <Flower2 className="spin" size={36} aria-hidden="true" />
            <p role="status">Opening your studio…</p>
          </>
        )}
      </main>
    );
  if (!auth.authenticated)
    return (
      <StudioLogin
        auth={auth}
        onLogin={load}
        navigate={navigate}
        name={publicData.settings.businessName}
      />
    );
  const s = data.settings,
    today = data.today;
  const nav = [
    [LayoutDashboard, "Overview"],
    [CalendarDays, "Bookings"],
    [ReceiptText, "Invoices"],
    [CircleDollarSign, "Income"],
    [Sparkles, "Services"],
    [SlidersHorizontal, "Availability"],
    [Settings2, "Settings"],
  ];
  const pending = data.bookings.filter((b) => b.status === "pending").length;
  function changePage(title) {
    setPage(title);
    setError("");
  }
  function invoiceFromBooking(b) {
    const existing = data.invoices.find((i) => i.booking_id === b.id);
    if (existing) {
      setViewInvoice(existing.id);
      return;
    }
    setInvoice({
      ...emptyInvoice(today),
      client: b.name,
      email: b.email,
      phone: b.phone,
      description: b.service_name,
      amount: String(b.price),
      booking_id: b.id,
      due: addDays(b.date, -7) > today ? addDays(b.date, -7) : today,
      quick: !!b.quick,
    });
  }
  return (
    <div className="studio-app">
      <aside className="sidebar">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
        >
          <Logo name={s.businessName} />
        </a>
        <span className="sidebar-caption">YOUR WORKSPACE</span>
        <nav aria-label="Studio sections">
          <label className="studio-section-picker">
            Studio section
            <select value={page} onChange={(e) => changePage(e.target.value)}>
              {nav.map(([, title]) => (
                <option key={title} value={title}>
                  {title === "Bookings" && pending ? `Bookings (${pending} pending)` : title}
                </option>
              ))}
            </select>
          </label>
          {nav.map(([Icon, title]) => (
            <button
              key={title}
              onClick={() => changePage(title)}
              className={page === title ? "active" : ""}
              aria-current={page === title ? "page" : undefined}
            >
              <Icon size={19} />
              <span>{title}</span>
              {title === "Bookings" && pending > 0 && <small>{pending}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="text-button" onClick={() => navigate("/")}>
            <ExternalLink size={17} /> Client booking page
          </button>
          <span className="small-copy muted">
            <LockKeyhole size={14} /> Private studio workspace
          </span>
          <button className="text-button" onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="workspace-header">
          <span>
            Studio workspace <span className="slash">/</span> {page}
          </span>
          <div>
            <span className="workspace-date">
              {dateLabel(today, { weekday: "long", year: "numeric" })}
            </span>
            <span className="avatar">{s.businessName.slice(0, 1)}</span>
          </div>
        </header>
        <div className="workspace-content">
          <div className="workspace-title">
            <div>
              <span className="eyebrow">
                {page === "Overview"
                  ? "A LITTLE CLARITY FOR YOUR DAY"
                  : "BEAUTIFULLY ORGANIZED"}
              </span>
              <h1>{page === "Overview" ? "Welcome to your studio." : page}</h1>
              <p>
                {
                  {
                    Overview:
                      "Your appointments, your business, your next beautiful moment.",
                    Bookings:
                      "Keep every appointment and client detail in one place.",
                    Invoices: "Less admin. More time doing what you love.",
                    Income: "A clear picture of what your artistry brings in.",
                    Services: "Your service menu, exactly the way you want it.",
                    Availability:
                      "Make space for work. Keep time for yourself.",
                    Settings: "Make this little corner of the internet yours.",
                  }[page]
                }
              </p>
            </div>
            {["Overview", "Invoices", "Income"].includes(page) && (
              <Button onClick={() => setInvoice(emptyInvoice(today))}>
                <Plus size={17} /> New invoice
              </Button>
            )}
            {page === "Bookings" && (
              <Button
                disabled={!data.services.some((item) => item.active)}
                onClick={() => setNewBooking(true)}
              >
                <Plus size={17} /> Add booking
              </Button>
            )}
            {page === "Services" && (
              <Button
                onClick={() =>
                  setService({
                    name: "",
                    category: "Occasion",
                    description: "",
                    price: "",
                    duration: 90,
                    active: true,
                  })
                }
              >
                <Plus size={17} /> Add service
              </Button>
            )}
          </div>
          {error && (
            <div className="error error-banner" role="alert">
              {error}
              <button
                className="icon-button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {page === "Overview" && (
            <Overview
              data={data}
              setPage={setPage}
              action={action}
              invoiceFromBooking={invoiceFromBooking}
              onViewInvoice={setViewInvoice}
            />
          )}
          {page === "Bookings" && (
            <Bookings
              data={data}
              action={action}
              invoiceFromBooking={invoiceFromBooking}
            />
          )}
          {page === "Invoices" && (
            <Invoices
              data={data}
              onView={setViewInvoice}
              onNew={() => setInvoice(emptyInvoice(today))}
            />
          )}
          {page === "Income" && (
            <Income data={data} onView={setViewInvoice} action={action} />
          )}
          {page === "Services" && (
            <div className="admin-service-grid">
              {data.services.map((x) => (
                <div className="panel admin-service" key={x.id}>
                  <div className="service-meta">
                    <span>{x.category}</span>
                    <Badge status={x.active ? "active" : "hidden"} />
                  </div>
                  <h3>{x.name}</h3>
                  <p>{x.description}</p>
                  <div>
                    <strong>{money(x.price, s.currency)}</strong>
                    <span>{durationLabel(x.duration)}</span>
                  </div>
                  <Button secondary onClick={() => setService({ ...x })}>
                    Edit service <ArrowUpRight size={16} />
                  </Button>
                </div>
              ))}
            </div>
          )}
          {page === "Availability" && (
            <Availability
              data={data}
              action={action}
              onSettings={() => setPage("Settings")}
            />
          )}
          {page === "Settings" && (
            <Settings
              data={data}
              action={async (...args) => {
                const ok = await action(...args);
                if (ok) await refreshPublic();
                return ok;
              }}
            />
          )}
          <footer className="workspace-footer">
            <span>A calmer kind of business.</span>
            <span>{s.businessName} · Studio</span>
          </footer>
        </div>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
      {newBooking && (
        <BookingModal
          ownerMode
          service={data.services.find((item) => item.active)}
          variants={data.services.filter((item) => item.active)}
          settings={s}
          today={today}
          onClose={async () => {
            setNewBooking(false);
            await load();
          }}
        />
      )}
      {invoice && (
        <InvoiceForm
          initial={invoice}
          currency={s.currency}
          onClose={() => setInvoice(null)}
          onSave={async (values) => {
            const d = await api("/invoices", values);
            setInvoice(null);
            await load();
            setPage("Invoices");
            setViewInvoice(d.id);
            setToast("Invoice created");
          }}
        />
      )}
      {service && (
        <ServiceForm
          initial={service}
          currency={s.currency}
          onClose={() => setService(null)}
          onSave={async (values) => {
            await api("/services/" + (service.id || "new"), values, "PUT");
            setService(null);
            await load();
            await refreshPublic();
            setToast("Service saved");
          }}
        />
      )}
      {viewInvoice && (
        <InvoiceDetail
          invoice={data.invoices.find((i) => i.id === viewInvoice)}
          settings={s}
          payments={(data.paymentHistory || data.payments).filter(
            (p) => p.invoice_id === viewInvoice,
          )}
          onClose={() => setViewInvoice(null)}
          action={action}
        />
      )}
    </div>
  );
}

function StudioLogin({ auth, onLogin, navigate, name }) {
  const tester = new URLSearchParams(location.search).get("tester") === "1";
  const signingIn = tester || auth.configured;
  const [password, setPassword] = useState(""),
    [setupKey, setSetupKey] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!signingIn && password !== confirm) {
      setError("Your passwords don’t match.");
      return;
    }
    setBusy(true);
    try {
      await api(
        tester ? "/tester-login" : auth.configured ? "/login" : "/setup",
        { password, setupKey },
      );
      await onLogin();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <button className="text-button login-back" onClick={() => navigate("/")}>
        <ArrowLeft size={17} /> Back to booking page
      </button>
      <div className="login-art">
        <span className="eyebrow">MORE ARTISTRY. LESS ADMIN.</span>
        <h1>
          Your business,
          <br />
          <em>beautifully balanced.</em>
        </h1>
        <p>
          A little space to bring your appointments,
          <br />
          invoices, and income together.
        </p>
      </div>
      <div className="login-form">
        <Logo name={name} />
        <span className="lock-circle">
          <LockKeyhole size={24} strokeWidth={1.3} />
        </span>
        <h2>
          {tester
            ? "Temporary tester access."
            : auth.configured
              ? "Welcome back."
              : "Make the studio yours."}
        </h2>
        <p>
          {tester
            ? "Use the temporary test password. This does not set or change the studio owner’s password."
            : auth.configured
              ? "Sign in to your private studio workspace."
              : "Choose a password to protect your bookings, invoices, and income. You only need to do this once."}
        </p>
        <form onSubmit={submit}>
          {!signingIn && (
            <Field
              label="One-time owner setup key"
              type="password"
              autoComplete="one-time-code"
              value={setupKey}
              onChange={(e) => setSetupKey(e.target.value)}
              required
            />
          )}
          <Field
            label={signingIn ? "Studio password" : "Create a studio password"}
            type="password"
            autoComplete={signingIn ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            maxLength={200}
            required
          />
          {!signingIn && (
            <Field
              label="Confirm your password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={8}
              required
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="full" disabled={busy}>
            {busy
              ? "Opening your studio…"
              : signingIn
                ? "Open my studio"
                : "Create my private workspace"}
            <ArrowRight size={17} />
          </Button>
        </form>
        <p className="small-copy muted">
          {tester
            ? "Temporary access expires automatically and can be revoked by the app manager."
            : auth.configured
              ? "Keep your password safe. Contact the app manager if you need an access reset."
              : "Use at least 8 characters. Save this password somewhere safe."}
        </p>
      </div>
    </div>
  );
}

function Stats({ data }) {
  const { invoices, bookings, payments, settings: s, today } = data;
  const current = payments.filter((i) => i.date.startsWith(today.slice(0, 7)));
  return (
    <div className="stats-grid">
      {[
        [
          CircleDollarSign,
          "Collected this month",
          money(
            current.reduce((n, i) => n + i.amount, 0),
            s.currency,
          ),
          "Based on the recorded payment date",
        ],
        [
          ReceiptText,
          "Unpaid invoice balance",
          money(
            invoices.reduce((n, i) => n + i.amount - i.paid, 0),
            s.currency,
          ),
          `${invoices.filter((i) => i.paid < i.amount).length} unpaid or part-paid invoices; excludes uninvoiced bookings`,
        ],
        [
          CalendarDays,
          "Confirmed appointments",
          bookings.filter(
            (b) =>
              (b.date > today || (b.date === today && b.time >= data.now)) &&
              b.status === "confirmed",
          ).length,
          "A little beauty to look forward to",
        ],
        [
          Users,
          "Awaiting your confirmation",
          bookings.filter((b) => b.status === "pending").length,
          "New requests from your booking page",
        ],
      ].map(([Icon, label, value, detail]) => (
        <div className="stat-card" key={label}>
          <div>
            <span>{label}</span>
            <Icon size={18} strokeWidth={1.4} />
          </div>
          <strong>{value}</strong>
          <small>{detail}</small>
        </div>
      ))}
    </div>
  );
}
function Overview({
  data,
  setPage,
  action,
  invoiceFromBooking,
  onViewInvoice,
}) {
  const upcoming = data.bookings
    .filter(
      (b) =>
        (b.date > data.today ||
          (b.date === data.today && b.time >= data.now)) &&
        b.status === "confirmed",
    )
    .slice(0, 5);
  return (
    <>
      <Stats data={data} />
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">WHAT’S COMING UP</span>
              <h2>Your next appointments</h2>
            </div>
            <button className="text-button" onClick={() => setPage("Bookings")}>
              View all <ArrowRight size={16} />
            </button>
          </div>
          {upcoming.length ? (
            <BookingList
              rows={upcoming}
              data={data}
              action={action}
              invoiceFromBooking={invoiceFromBooking}
            />
          ) : (
            <Empty
              title="Room for beautiful things."
              description="New booking requests will appear here. Start by making your service menu your own."
              action={
                <Button secondary onClick={() => setPage("Services")}>
                  Customize services <ArrowUpRight size={16} />
                </Button>
              }
            />
          )}
        </section>
        <aside className="studio-note">
          <span className="eyebrow">YOUR STUDIO, READY TO GROW</span>
          <h2>
            Let’s make
            <br />
            <em>this yours.</em>
          </h2>
          <p>
            Set your prices, add your working hours, and personalize the
            details. Your next chapter starts here.
          </p>
          <button className="text-button" onClick={() => setPage("Settings")}>
            Set up your studio <ArrowUpRight size={18} />
          </button>
          <div className="note-divider" />
          <small>
            Private studio workspace.
            <br />
            Clients never need a login to request a booking.
          </small>
        </aside>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">LESS PAPERWORK, MORE PEACE OF MIND</span>
            <h2>Recent invoices</h2>
          </div>
          <button className="text-button" onClick={() => setPage("Invoices")}>
            View invoices <ArrowRight size={16} />
          </button>
        </div>
        {data.invoices.length ? (
          <InvoiceTable
            rows={data.invoices.slice(0, 4)}
            currency={data.settings.currency}
            onView={onViewInvoice}
            today={data.today}
          />
        ) : (
          <Empty
            icon={ReceiptText}
            title="Your first invoice starts something good."
            description="Create an invoice to start tracking your income and outstanding balances."
          />
        )}
      </section>
    </>
  );
}
function BookingTerms() {
  return (
    <details className="booking-terms" open>
      <summary>{bookingMessage("termsTitle")}</summary>
      <ul>
        {[
          "termsDeposit", "termsPackage", "termsPayment", "termsCancellation",
          "termsTiming", "termsSpace", "termsTransport", "termsPreparation",
        ].map((key) => <li key={key}>{bookingMessage(key)}</li>)}
      </ul>
      <a href="/pricelists/moment.pdf#page=4" target="_blank" rel="noreferrer">
        {bookingMessage("termsGuide")}
      </a>
    </details>
  );
}
function BookingLocationFields({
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
        value={location.patokan}
        maxLength={500}
        onChange={(e) => onChange("patokan", e.target.value)}
      />
    </fieldset>,
  );
}
function BookingAddress({ booking, action }) {
  const [open, setOpen] = useState(false),
    [location, setLocation] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <button
        className="text-button"
        onClick={() => {
          setError("");
          setLocation({
            address: booking.address || "",
            patokan: booking.patokan || "",
            maps_url: booking.maps_url || "",
          });
          setOpen(true);
        }}
      >
        Edit location <MapPin size={14} />
      </button>
      {open && (
        <Modal title="Makeup location" onClose={() => setOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (
                  await action(
                    "/bookings/" + booking.id + "/address",
                    location,
                    "PATCH",
                    "Location saved",
                    setError,
                  )
                )
                  setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            <BookingLocationFields
              location={location}
              onChange={(field, value) =>
                setLocation({ ...location, [field]: value })
              }
            />
            {error && <p className="error" role="alert">{error}</p>}
            <Button type="submit" disabled={busy}>
              Save location
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
function reminderLink(b, s) {
  return `https://wa.me/${whatsapp(b.phone)}?text=${encodeURIComponent(`Halo ${b.name}, pengingat appointment Makeup with Rien:\n${b.service_name}\n${dateLabel(b.date)} pukul ${b.time} ${timezoneLabel(s.timezone)}\nLokasi: ${b.address || b.maps_url || "Mohon konfirmasi alamat dengan Rien."}\n\nPersiapan pada hari appointment:\n• Wajah bersih dan sudah dicuci.\n• Rambut kering, tidak basah atau lembap.\n• Hijab dan ciput sudah disetrika.\n• Gunakan atasan berkancing atau longgar.\n\nReferensi: ${b.id}. Sampai bertemu!`)}`;
}
function bookingContactLink(b, timezone) {
  const statuses = {
    confirmed: "your appointment is confirmed.",
    pending: "your request is awaiting studio confirmation.",
    completed: "your appointment is marked completed. Thank you.",
    cancelled: "this appointment is cancelled.",
  };
  const text = messageText(
    "Hi {client}, about your {service} appointment on {date} at {time} {zone} ({ref}): {status}",
    {
      client: b.name,
      service: clientText(b.service_name),
      date: b.date,
      time: b.time,
      zone: timezoneLabel(timezone),
      ref: b.id,
      status: clientText(statuses[b.status] || "please contact the studio about your appointment."),
    },
    clientText,
  );
  const policy = b.status === "pending" ? " " + clientBookingMessage("bookingConfirmation") : "";
  return `https://wa.me/${whatsapp(b.phone)}?text=${encodeURIComponent(text + policy)}`;
}
function BookingList({ rows, data, action, invoiceFromBooking }) {
  return (
    <div className="booking-list">
      {rows.map((b) => {
        const invoice = data.invoices.find((i) => i.booking_id === b.id),
          paid = invoice?.paid || 0,
          total = invoice?.amount || b.price;
        return (
          <article className="booking-row" key={b.id}>
            <div className="booking-date">
              <strong>{new Date(b.date + "T12:00").getDate()}</strong>
              <span>
                {dateLabel(b.date, { month: "short", day: undefined })}
              </span>
            </div>
            <div className="booking-info">
              <h3>{b.name}</h3>
              <span>
                {b.service_name} · {b.time} {timezoneLabel(data.settings.timezone)}
                {" · "}{durationLabel(b.duration)}
              </span>
              <span className="small-copy">
                <a
                  className="text-button"
                  href={bookingContactLink(b, data.settings.timezone)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle size={14} /> {b.phone}
                </a>
                {b.email && ` · ${b.email}`}
              </span>
              {b.notes && <p>{b.notes}</p>}
              {b.address && (
                <p>
                  <MapPin size={13} /> {b.address}
                </p>
              )}
              {b.patokan && <p><strong>Patokan:</strong> {b.patokan}</p>}
              {b.maps_url && (
                <p>
                  <a className="text-button" href={b.maps_url} target="_blank" rel="noreferrer">
                    <MapPin size={13} /> Open in Google Maps
                  </a>
                </p>
              )}
              <div className="booking-payment">
                <span>
                  DP / paid{" "}
                  <strong>{money(paid, data.settings.currency)}</strong>
                </span>
                <span>
                  Balance{" "}
                  <strong>{money(total - paid, data.settings.currency)}</strong>
                </span>
              </div>
              <small>{b.id}</small>
            </div>
            <div className="booking-actions">
              <Badge status={b.status} />
              <strong>{money(total, data.settings.currency)}</strong>
              <div>
                {b.status === "pending" && (
                  <button
                    className="text-button"
                    onClick={() =>
                      confirm(
                        [
                          `Confirm ${b.name} for ${dateLabel(b.date)} at ${b.time} ${timezoneLabel(data.settings.timezone)}?`,
                          bookingMessage("bookingConfirmation"),
                          paid === 0 && "No deposit or payment is recorded for this booking. Confirm anyway?",
                          "This does not message the client.",
                        ].filter(Boolean).join("\n\n"),
                      ) &&
                      action(
                        "/bookings/" + b.id,
                        { status: "confirmed" },
                        "PATCH",
                        "Appointment confirmed",
                      )
                    }
                  >
                    Confirm <Check size={14} />
                  </button>
                )}
                {b.status === "confirmed" && (
                  <button
                    className="text-button"
                    onClick={() =>
                      action(
                        "/bookings/" + b.id,
                        { status: "completed" },
                        "PATCH",
                        "Appointment completed",
                      )
                    }
                  >
                    Complete <Check size={14} />
                  </button>
                )}
                {b.status === "confirmed" && (
                  <a
                    className="text-button"
                    href={calendarLink(b, data.settings)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <CalendarDays size={13} /> Add to Google Calendar
                  </a>
                )}
                {!invoice && b.status !== "cancelled" && (
                  <a
                    className="text-button"
                    href={reminderLink(b, data.settings)}
                    target="_blank"
                    rel="noreferrer"
                    hidden={b.status !== "confirmed"}
                  >
                    <MessageCircle size={14} /> WhatsApp reminder
                    {b.date === addDays(data.today, 1) ? " · Tomorrow" : ""}
                  </a>
                )}
                {invoice && b.status === "confirmed" && (
                  <a
                    className="text-button"
                    href={reminderLink(b, data.settings)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle size={14} /> WhatsApp reminder
                    {b.date === addDays(data.today, 1) ? " · Tomorrow" : ""}
                  </a>
                )}
                <BookingAddress booking={b} action={action} />
                {!invoice && b.status !== "cancelled" && (
                  <button
                    className="text-button"
                    onClick={() => invoiceFromBooking(b)}
                  >
                    Create invoice <ReceiptText size={14} />
                  </button>
                )}
                {(b.status !== "cancelled" || invoice) && (
                  <button
                    className="text-button"
                    onClick={() =>
                      invoiceFromBooking({ ...b, quick: !invoice })
                    }
                  >
                    {invoice ? "View DP / invoice" : "Record DP"}{" "}
                    <ReceiptText size={14} />
                  </button>
                )}
                {["pending", "confirmed"].includes(b.status) && (
                  <button
                    className="text-button danger-text"
                    onClick={() => {
                      if (
                        confirm(
                          `Cancel ${b.name}'s appointment permanently? It cannot be reopened; a new request will be needed. The time becomes available again. ${paid ? money(paid, data.settings.currency) + " has been paid. Any refund must be handled separately. " : ""}Existing invoices and payments remain unchanged.`,
                        )
                      )
                        action(
                          "/bookings/" + b.id,
                          { status: "cancelled" },
                          "PATCH",
                          "Appointment cancelled",
                        );
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
function Bookings({ data, action, invoiceFromBooking }) {
  const [filter, setFilter] = useState("All"),
    [search, setSearch] = useState("");
  const rows = data.bookings.filter(
    (b) =>
      (filter === "All" || b.status === filter.toLowerCase()) &&
      `${b.name} ${b.phone} ${b.service_name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <section className="panel">
      <div className="list-toolbar">
        <div className="filter-row compact">
          {["All", "Pending", "Confirmed", "Completed", "Cancelled"].map(
            (x) => (
              <button
                className={"filter " + (filter === x ? "active" : "")}
                onClick={() => setFilter(x)}
                key={x}
              >
                {x}
              </button>
            ),
          )}
        </div>
        <label className="search">
          <span>Search bookings</span>
          <Search size={17} />
          <input
            placeholder="Search clients…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {rows.length ? (
        <BookingList
          rows={rows}
          data={data}
          action={action}
          invoiceFromBooking={invoiceFromBooking}
        />
      ) : (
        <Empty
          title="No appointments here just yet."
          description="Bookings from your client page appear here, ready for you to confirm."
        />
      )}
    </section>
  );
}
const invoiceStatus = (i, today) =>
  i.paid >= i.amount
    ? "paid"
    : i.paid > 0
      ? "partial"
      : i.due < today
        ? "overdue"
        : "unpaid";
function InvoiceTable({ rows, currency, onView, today }) {
  return (
    <>
      <div className="table-scroll invoice-desktop">
        <table>
          <thead>
            <tr>
              <th>Invoice / client</th>
              <th>Date</th>
              <th>Status</th>
              <th className="number">Total</th>
              <th className="number">Balance</th>
              <th><span className="sr-only">View</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td>
                  <button className="table-link" onClick={() => onView(i.id)}>
                    {i.client}
                  </button>
                  <small>{i.id}</small>
                </td>
                <td>
                  {dateLabel(i.date)}
                  <small>Due {dateLabel(i.due)}</small>
                </td>
                <td><Badge status={invoiceStatus(i, today)} /></td>
                <td className="number">{money(i.amount, currency)}</td>
                <td className="number">{money(i.amount - i.paid, currency)}</td>
                <td>
                  <button
                    className="icon-button"
                    aria-label={"View invoice for " + i.client}
                    onClick={() => onView(i.id)}
                  >
                    <ArrowUpRight size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="invoice-mobile">
        {rows.map((i) => (
          <li key={i.id}>
            <div className="invoice-mobile-head">
              <strong>{i.client}</strong>
              <Badge status={invoiceStatus(i, today)} />
            </div>
            <small>{i.id} · {dateLabel(i.date)} · Due {dateLabel(i.due)}</small>
            <dl>
              <div>
                <dt>Total</dt>
                <dd>{money(i.amount, currency)}</dd>
              </div>
              <div>
                <dt>Balance due</dt>
                <dd>{money(i.amount - i.paid, currency)}</dd>
              </div>
            </dl>
            <Button
              secondary
              className="small"
              onClick={() => onView(i.id)}
              aria-label={`View invoice for ${i.client}`}
            >
              View invoice <ArrowUpRight size={16} />
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
function Invoices({ data, onView, onNew }) {
  const [filter, setFilter] = useState("All"),
    [search, setSearch] = useState("");
  const rows = data.invoices.filter(
    (i) =>
      (filter === "All" ||
        (filter === "Unpaid" ? i.paid < i.amount : i.paid >= i.amount)) &&
      `${i.client} ${i.id}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="invoice-summary">
        <span>{data.invoices.length} invoices</span>
        <span>
          <i className="dot" />{" "}
          {data.invoices.filter((i) => i.paid >= i.amount).length} paid
        </span>
        <span>
          {money(
            data.invoices.reduce((n, i) => n + i.amount - i.paid, 0),
            data.settings.currency,
          )}{" "}
          outstanding
        </span>
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <div className="filter-row compact">
            {["All", "Unpaid", "Paid"].map((x) => (
              <button
                className={"filter " + (filter === x ? "active" : "")}
                onClick={() => setFilter(x)}
                key={x}
              >
                {x}
              </button>
            ))}
          </div>
          <label className="search">
            <span>Search invoices</span>
            <Search size={17} />
            <input
              placeholder="Search invoices…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {rows.length ? (
          <InvoiceTable
            rows={rows}
            currency={data.settings.currency}
            onView={onView}
            today={data.today}
          />
        ) : (
          <Empty
            icon={ReceiptText}
            title="A fresh page for your business."
            description="Create your first invoice. Keep track of what’s paid, what’s due, and what’s next."
            action={
              <Button secondary onClick={onNew}>
                <Plus size={16} /> Create invoice
              </Button>
            }
          />
        )}
      </section>
    </>
  );
}
function InvoiceForm({ initial, currency, onClose, onSave }) {
  const [values, setValues] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...values,
        amount: Number(values.amount),
        paid: Number(values.paid),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (initial.quick)
    return (
      <Modal title="Record a down payment." onClose={onClose}>
        <p>
          {values.client} · {values.description}
        </p>
        <p className="muted small-copy">
          A linked invoice is created automatically for this payment. You can
          view or share it later. Total:{" "}
          {money(Number(values.amount), currency)}.
        </p>
        <form onSubmit={submit}>
          <MoneyField
            label={`Down payment (${currency})`}
            currency={currency}
            value={values.paid}
            onChange={(e) => change("paid", e.target.value)}
            required
          />
          <Field
            label="Payment / invoice date"
            type="date"
            value={values.date}
            onChange={(e) => {
              change("date", e.target.value);
              if (e.target.value > values.due) change("due", e.target.value);
            }}
            required
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || Number(values.paid) <= 0}>
            {busy ? "Saving…" : "Save down payment"}
          </Button>
        </form>
      </Modal>
    );
  return (
    <Modal title="A new invoice." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field
            label="Client name"
            value={values.client}
            maxLength={100}
            required
            onChange={(e) => change("client", e.target.value)}
          />
          <Field
            label="WhatsApp number"
            placeholder="+62 812 3456 7890"
            type="tel"
            value={values.phone}
            onChange={(e) => change("phone", e.target.value)}
          />
        </div>
        <p className="field-hint">
          Include country code for WhatsApp. Indonesian numbers starting with 0
          use +62.
        </p>
        <Field
          label="Client email (optional)"
          type="email"
          value={values.email}
          onChange={(e) => change("email", e.target.value)}
        />
        <Field label="Service / invoice items">
          <textarea
            value={values.description}
            placeholder="Bridal makeup: 1 session\nTravel fee: included"
            maxLength={1000}
            required
            onChange={(e) => change("description", e.target.value)}
          />
        </Field>
        <div className="form-grid">
          <MoneyField
            label={`Invoice total (${currency})`}
            currency={currency}
            type="number"
            min="1"
            step="1"
            max="1000000000"
            value={values.amount}
            required
            onChange={(e) => change("amount", e.target.value)}
          />
          <MoneyField
            label={`Already paid (${currency})`}
            currency={currency}
            type="number"
            min="0"
            step="1"
            max={values.amount || 1000000000}
            value={values.paid}
            required
            onChange={(e) => change("paid", e.target.value)}
          />
        </div>
        <div className="form-grid">
          <Field
            label="Invoice date"
            type="date"
            value={values.date}
            required
            onChange={(e) => change("date", e.target.value)}
          />
          <Field
            label="Due date"
            type="date"
            value={values.due}
            min={values.date}
            required
            onChange={(e) => change("due", e.target.value)}
          />
        </div>
        <div className="invoice-total">
          <span>Balance due</span>
          <strong>
            {money(
              Math.max(0, Number(values.amount) - Number(values.paid)),
              currency,
            )}
          </strong>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="full" disabled={busy}>
          {busy ? "Creating invoice…" : "Create invoice"}
          <ArrowRight size={17} />
        </Button>
        <p className="muted small-copy">
          You can send the invoice through WhatsApp after creating it. Payments
          are recorded manually, not charged online.
        </p>
      </form>
    </Modal>
  );
}
function InvoiceDetail({ invoice: i, settings: s, onClose, action, payments }) {
  const [payment, setPayment] = useState(""),
    [paymentDate, setPaymentDate] = useState(() => todayAtStudio(s.timezone)),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false);
  if (!i) return null;
  const url = `${location.origin}/invoice/${i.token}`;
  const message = messageText(
    "Hi {client}, here is your invoice from {studio}.\n\n{ref}\n{items}\n{appointment}\nTotal: {total}\nPaid: {paid}\nBalance due: {balance}\nDue: {due}\n{bank}{bookingPolicy}\nView your invoice and save as PDF:\n{url}\n\nThank you!",
    {
      client: i.client,
      studio: s.businessName,
      ref: i.id,
      items: clientText(i.description),
      appointment: i.appointment_date
        ? messageText("Appointment: {date} {time} {zone}", {
            date: i.appointment_date,
            time: i.appointment_time,
            zone: timezoneLabel(s.timezone),
          }, clientText)
        : "",
      total: money(i.amount, s.currency),
      paid: money(i.paid, s.currency),
      balance: money(i.amount - i.paid, s.currency),
      due: dateLabel(i.due, { year: "numeric" }),
      bank: i.bank_details
        ? messageText("Bank details:\n{bank}", { bank: i.bank_details }, clientText)
        : "",
      bookingPolicy: i.booking_status === "pending" ? "\n" + clientBookingMessage("bookingConfirmation") : "",
      url,
    },
    clientText,
  );
  async function share() {
    setError("");
    const win = window.open(
      `https://wa.me/${whatsapp(i.phone)}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
    if (!win) {
      setError(
        "Your browser blocked WhatsApp. Allow pop-ups or copy the invoice link instead.",
      );
      return;
    }
    win.opener = null;
    try {
      await action(
        "/invoices/" + i.id + "/share",
        {},
        "POST",
        "WhatsApp opened. Send the message in WhatsApp.",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  async function pay(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const ok = await action(
        "/invoices/" + i.id + "/payment",
        { amount: Number(payment), date: paymentDate },
        "PATCH",
        "Payment recorded",
      );
      if (ok) setPayment("");
      else
        setError(
          "Payment could not be saved. Check the remaining balance and try again.",
        );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Invoice details." onClose={onClose} wide>
      <InvoicePaper
        invoice={i}
        settings={s}
        payments={payments}
        onVoid={(p) => {
          const reason = prompt(
            "Correct this payment entry (not a refund). Explain what was wrong; the original entry remains in the audit history. After correction, record the correct payment below.",
          );
          if (
            reason &&
            confirm(
              `Remove ${money(p.amount, s.currency)} from received income and reopen the invoice balance? This does NOT refund money.`,
            )
          )
            action(
              "/payments/" + p.id + "/void",
              { reason },
              "POST",
              "Payment entry corrected. Record the correct amount/date below.",
            );
        }}
      />
      <div className="invoice-share">
        <h3>Send it with a personal touch.</h3>
        <p>
          Open your client’s WhatsApp with the invoice details and link ready to
          send.
        </p>
        <div className="button-row">
          <Button onClick={share} disabled={!i.phone}>
            <MessageCircle size={17} /> Open in WhatsApp
          </Button>
          <Button
            secondary
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              } catch {
                setError(
                  "Could not copy. Open the invoice and copy its address.",
                );
              }
            }}
          >
            <Copy size={16} />
            {copied ? "Link copied" : "Copy link"}
          </Button>
          <a
            className="button secondary"
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            <Download size={16} /> View / save PDF
          </a>
        </div>
        {!i.phone && (
          <p className="small-copy muted">
            No client phone was provided. Copy the invoice link to share it
            manually.
          </p>
        )}
        <p className="small-copy muted">
          {i.shared_at
            ? `WhatsApp opened ${new Date(i.shared_at).toLocaleString(undefined, {
                timeZone: s.timezone || DEFAULT_STUDIO_TIMEZONE,
              })} ${timezoneLabel(s.timezone)}. `
            : ""}
          You still tap Send in WhatsApp. Delivery is not tracked. These invoice
          links are private. Share them only with the intended client.
        </p>
      </div>
      {i.paid < i.amount && (
        <form className="payment-form" onSubmit={pay}>
          <MoneyField
            label={`Record payment (${s.currency})`}
            currency={s.currency}
            type="number"
            min="1"
            step="1"
            max={i.amount - i.paid}
            value={payment}
            onChange={(e) => setPayment(e.target.value)}
            placeholder="Amount received"
            required
          />
          <Field
            label="Payment date"
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            required
          />
          <Button secondary type="submit" disabled={busy}>
            {busy ? "Saving…" : "Record payment"} <Check size={16} />
          </Button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
function InvoicePaper({ invoice: i, settings: s, payments = [], onVoid }) {
  const [copyState, setCopyState] = useState("Copy payment details");
  return localize(
    <article className="invoice-paper">
      <div className="invoice-paper-top">
        <Logo name={s.businessName} />
        <span>
          INVOICE<strong>{i.id}</strong>
        </span>
      </div>
      <div className="invoice-address">
        <div>
          <span className="eyebrow">BILLED TO</span>
          <h3>{i.client}</h3>
          <Badge
            status={
              i.paid === i.amount ? "paid" : i.paid > 0 ? "part-paid" : "unpaid"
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
          <p>Due {dateLabel(i.due, { year: "numeric" })}</p>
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
        <p className="balance">
          <span>Balance due</span>
          <strong>{money(i.amount - i.paid, s.currency)}</strong>
        </p>
      </div>
      {i.booking_status === "pending" && <p className="small-copy">{bookingMessage("bookingConfirmation")}</p>}
      {i.bank_details && (
        <div className="bank-details">
          <span className="eyebrow">PAYMENT DETAILS</span>
          <p>{i.bank_details}</p>
          <button
            className="text-button no-print"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(i.bank_details);
                setCopyState("Payment details copied");
              } catch {
                setCopyState("Select the payment details above to copy");
              }
            }}
          >
            <Copy size={15} /> {copyState}
          </button>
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
              <MessageCircle size={15} /> Contact studio about payment
            </a>
          )}
        </div>
      )}
      {!!payments.length && (
        <div className="payment-history">
          <h3>Payment history</h3>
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
  const { booking: b, settings: s } = data;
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
          To correct details, change the time, or cancel, contact the studio
          using this reference. Keep this link private.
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
      <a className="button secondary" href="/#services">
        Book again / browse services
      </a>
    </main>,
  );
}
function Income({ data, onView, action }) {
  const [month, setMonth] = useState(data.today.slice(0, 7));
  const [expenseForm, setExpenseForm] = useState(null);
  const rows = data.invoices.filter((i) => i.date.startsWith(month));
  const expenses = data.expenses.filter((e) => e.date.startsWith(month));
  const payments = data.payments.filter((p) => p.date.startsWith(month));
  const total = rows.reduce((n, i) => n + i.amount, 0),
    paid = payments.reduce((n, i) => n + i.amount, 0),
    spent = expenses.reduce((n, e) => n + e.amount, 0);
  function exportCSV() {
    const escape = (v) =>
      '"' +
      String(v)
        .replace(/^[\t\r\n=+@-]/, "'" + String(v)[0])
        .replaceAll('"', '""') +
      '"';
    const csv = [
      [
        "Type",
        "Reference",
        "Date",
        "Description",
        "Money in",
        "Money out",
        "Currency",
      ],
      ...payments.map((p) => [
        "Payment",
        p.invoice_id,
        p.date,
        data.invoices.find((i) => i.id === p.invoice_id)?.client || "",
        p.amount,
        0,
        data.settings.currency,
      ]),
      ...expenses.map((e) => [
        "Expense",
        e.id,
        e.date,
        e.category + ": " + e.description,
        0,
        e.amount,
        data.settings.currency,
      ]),
    ]
      .map((r) => r.map(escape).join(","))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `studio-income-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <div className="income-toolbar">
        <Field
          label="Month"
          type="month"
          value={month}
          required
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        <div className="button-row">
          <Button secondary onClick={exportCSV}>
            <Download size={16} /> Export CSV
          </Button>
          <Button onClick={() => setExpenseForm({})}>
            <Plus size={16} /> Add expense
          </Button>
        </div>
      </div>
      <div className="stats-grid three">
        {[
          ["Income received", paid],
          ["Expenses", spent],
          ["Estimated profit", paid - spent],
        ].map(([label, value]) => (
          <div className="stat-card" key={label}>
            <span>{label}</span>
            <strong>{money(value, data.settings.currency)}</strong>
            <small>
              {new Date(month + "-01T12:00").toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
              })}{" "}
              · by payment / expense date
            </small>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h2>Expenses</h2>
          <span className="muted small-copy">{expenses.length} entries</span>
        </div>
        {expenses.length ? (
          <div className="expense-list">
            {expenses.map((e) => (
              <div className="expense-row" key={e.id}>
                <span className="expense-icon">
                  <ReceiptText size={18} />
                </span>
                <div>
                  <strong>{e.description}</strong>
                  <span>
                    {e.category} · {dateLabel(e.date)}
                  </span>
                </div>
                <strong>{money(e.amount, data.settings.currency)}</strong>
                <button
                  className="icon-button"
                  aria-label={"Edit expense " + e.description}
                  onClick={() => setExpenseForm(e)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={"Delete expense " + e.description}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this expense? This will update your profit totals.",
                      )
                    )
                      action(
                        "/expenses/" + e.id,
                        {},
                        "DELETE",
                        "Expense deleted",
                      );
                  }}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            icon={ReceiptText}
            title="Little costs count, too."
            description="Record products, transport, tools, and other business costs to see what you really earn."
            action={
              <Button secondary onClick={() => setExpenseForm({})}>
                <Plus size={16} /> Record an expense
              </Button>
            }
          />
        )}
      </section>
      <p className="income-explainer">
        Estimated profit = payments received minus recorded expenses in this
        month. It excludes unrecorded costs and taxes. An initial deposit uses
        the invoice date; additional payments use their recorded payment date.
      </p>
      <section className="panel">
        <div className="panel-heading">
          <h2>This month’s invoices</h2>
          <span className="muted small-copy">
            {money(total, data.settings.currency)} invoiced
          </span>
        </div>
        {rows.length ? (
          <InvoiceTable
            rows={rows}
            currency={data.settings.currency}
            today={data.today}
            onView={onView}
          />
        ) : (
          <Empty
            icon={CircleDollarSign}
            title="A clear view starts with one invoice."
            description="Your totals update automatically when you create invoices and record payments."
          />
        )}
      </section>
      {expenseForm && (
        <ExpenseForm
          today={month === data.today.slice(0, 7) ? data.today : month + "-01"}
          initial={expenseForm}
          currency={data.settings.currency}
          onClose={() => setExpenseForm(false)}
          onSave={async (values) => {
            const ok = await action(
              expenseForm.id ? "/expenses/" + expenseForm.id : "/expenses",
              values,
              expenseForm.id ? "PATCH" : "POST",
              "Expense recorded",
            );
            if (ok) setExpenseForm(false);
            else
              throw new Error(
                "Could not save this expense. Please check your entries and try again.",
              );
          }}
        />
      )}
    </>
  );
}
function ExpenseForm({ today, currency, onClose, onSave, initial = {} }) {
  const [v, setV] = useState({
      description: "",
      category: "Products",
      amount: "",
      date: today,
      ...initial,
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (key, value) => setV((old) => ({ ...old, [key]: value }));
  return (
    <Modal title="Keep the little costs in view." onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSave({ ...v, amount: Number(v.amount) });
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Field
          label="What was this for?"
          value={v.description}
          maxLength={500}
          placeholder="Foundation restock, transport to a client…"
          required
          onChange={(e) => change("description", e.target.value)}
        />
        <Field label="Category">
          <select
            value={v.category}
            onChange={(e) => change("category", e.target.value)}
          >
            {["Products", "Transport", "Tools & equipment", "Other"].map(
              (c) => (
                <option key={c}>{c}</option>
              ),
            )}
          </select>
        </Field>
        <div className="form-grid">
          <MoneyField
            label={`Amount (${currency})`}
            currency={currency}
            type="number"
            min="1"
            step="1"
            max="1000000000"
            value={v.amount}
            required
            onChange={(e) => change("amount", e.target.value)}
          />
          <Field
            label="Expense date"
            type="date"
            value={v.date}
            required
            onChange={(e) => change("date", e.target.value)}
          />
        </div>
        <Button className="full" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Record expense"}
          <Check size={17} />
        </Button>
      </form>
    </Modal>
  );
}
function ServiceForm({ initial, currency, onClose, onSave }) {
  const [v, setV] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (key, value) => setV((x) => ({ ...x, [key]: value }));
  return (
    <Modal
      title={initial.id ? "Refine your service." : "Something new on the menu."}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSave({
              ...v,
              price: Number(v.price),
              duration: Number(v.duration),
            });
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field
          label="Service name"
          value={v.name}
          maxLength={100}
          required
          onChange={(e) => change("name", e.target.value)}
        />
        <Field label="Category">
          <select
            value={v.category}
            onChange={(e) => change("category", e.target.value)}
          >
            {[
              ...new Set([
                "Occasion",
                "Bridal",
                "Everyday",
                "Other",
                v.category,
              ]),
            ].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Description">
          <textarea
            value={v.description}
            maxLength={1000}
            required
            onChange={(e) => change("description", e.target.value)}
          />
        </Field>
        <div className="form-grid">
          <MoneyField
            label={`Price (${currency})`}
            currency={currency}
            value={v.price}
            type="number"
            min="1"
            max="1000000000"
            step="1"
            required
            onChange={(e) => change("price", e.target.value)}
          />
          <Field
            label="Duration (minutes)"
            value={v.duration}
            type="number"
            min="30"
            max="480"
            step="30"
            required
            onChange={(e) => change("duration", e.target.value)}
          />
        </div>
        {initial.id && (
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={!!v.active}
              onChange={(e) => change("active", e.target.checked)}
            />{" "}
            Show on client booking page
          </label>
        )}
        <p className="muted small-copy">
          Existing bookings keep their original service name, duration, and
          price.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="full" disabled={busy}>
          {busy ? "Saving…" : "Save service"}
          <Check size={17} />
        </Button>
      </form>
    </Modal>
  );
}
function Availability({ data, action, onSettings }) {
  const [date, setDate] = useState("");
  return (
    <div className="settings-grid">
      <section className="panel padded">
        <span className="eyebrow">YOUR WEEKLY RHYTHM</span>
        <h2>Working hours</h2>
        <Button secondary onClick={onSettings}>
          Edit working days / hours <ArrowUpRight size={16} />
        </Button>
        <p className="muted">
          Appointments fit entirely within these hours, in{" "}
          {timezoneLabel(data.settings.timezone)}.
        </p>
        <div className="schedule-days">
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((d, i) => (
            <div key={d}>
              <span>{d}</span>
              <strong
                className={data.settings.openDays.includes(i) ? "" : "muted"}
              >
                {data.settings.openDays.includes(i)
                  ? data.settings.hoursStart + " – " + data.settings.hoursEnd
                  : "Closed"}
              </strong>
            </div>
          ))}
        </div>
        <p className="small-copy muted">
          Edit your weekly working days and hours in Settings. Only confirmed
          bookings block their time; anonymous requests cannot reserve the
          calendar. Clients can book up to 90 days ahead.
        </p>
      </section>
      <section className="panel padded">
        <span className="eyebrow">KEEP SOME TIME FOR YOU</span>
        <h2>Days off</h2>
        <p className="muted">
          Block a whole day for a break, a private event, or anything else.
          Existing appointments are not cancelled.
        </p>
        <form
          className="block-date-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await action("/blocked-dates", { date }, "POST", "Day blocked"))
              setDate("");
          }}
        >
          <Field
            label="Block a date"
            type="date"
            min={data.today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
          <Button secondary type="submit">
            <Plus size={17} /> Block day
          </Button>
        </form>
        <div className="blocked-list">
          {data.blockedDates.length ? (
            data.blockedDates.map((d) => (
              <div key={d}>
                <CalendarDays size={17} />
                <span>
                  {dateLabel(d, { weekday: "short", year: "numeric" })}
                </span>
                <button
                  className="icon-button"
                  aria-label={"Unblock " + d}
                  onClick={() =>
                    action("/blocked-dates/" + d, {}, "DELETE", "Day unblocked")
                  }
                >
                  <X size={16} />
                </button>
              </div>
            ))
          ) : (
            <p className="small-copy muted">
              No blocked dates. Your calendar follows your weekly hours.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
function Settings({ data, action }) {
  const [v, setV] = useState(data.settings),
    [busy, setBusy] = useState(false);
  const change = (key, value) => setV((x) => ({ ...x, [key]: value }));
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await action("/settings", v, "PUT", "Studio settings saved");
        setBusy(false);
      }}
    >
      <div className="settings-grid">
        <section className="panel padded">
          <span className="eyebrow">THE PERSONAL TOUCH</span>
          <h2>Your studio details</h2>
          <Field
            label="Business name"
            value={v.businessName}
            maxLength={80}
            onChange={(e) => change("businessName", e.target.value)}
            required
          />
          <Field
            label="Tagline"
            value={v.tagline}
            maxLength={150}
            onChange={(e) => change("tagline", e.target.value)}
            required
          />
          <Field
            label="Location / service area"
            value={v.location}
            maxLength={150}
            onChange={(e) => change("location", e.target.value)}
            required
          />
          <Field
            label="Studio WhatsApp number"
            value={v.phone}
            type="tel"
            placeholder="+62 812 3456 7890"
            onChange={(e) => change("phone", e.target.value)}
          />
          <p className="field-hint">
            Used for the client’s “Notify studio on WhatsApp” button. This opens
            WhatsApp; it does not send automatic alerts.
          </p>
          <Field
            label="Studio email"
            type="email"
            value={v.email}
            onChange={(e) => change("email", e.target.value)}
          />
          <Field label="Note below your service menu">
            <textarea
              value={v.bookingNote}
              maxLength={500}
              onChange={(e) => change("bookingNote", e.target.value)}
            />
          </Field>
        </section>
        <div>
          <section className="panel padded">
            <span className="eyebrow">THE PRACTICAL DETAILS</span>
            <h2>Time & money</h2>
            <div className="form-grid">
              <Field label="Currency">
                <select
                  value={v.currency}
                  onChange={(e) => change("currency", e.target.value)}
                  disabled={
                    data.invoices.length > 0 ||
                    data.bookings.length > 0 ||
                    data.expenses.length > 0
                  }
                >
                  {["IDR", "USD", "SGD", "MYR", "AUD", "GBP", "EUR"].map(
                    (c) => (
                      <option key={c}>{c}</option>
                    ),
                  )}
                </select>
              </Field>
              <Field label="Timezone">
                <select
                  value={v.timezone}
                  onChange={(e) => change("timezone", e.target.value)}
                >
                  {[
                    ...new Set([
                      DEFAULT_STUDIO_TIMEZONE,
                      "Asia/Makassar",
                      "Asia/Jayapura",
                      "Asia/Singapore",
                      "Asia/Kuala_Lumpur",
                      "Australia/Sydney",
                      "Europe/London",
                      "America/New_York",
                      v.timezone,
                    ]),
                  ].map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="field-hint">
              Currency locks after the first booking or financial record. Prices
              are entered in whole currency units.
            </p>
            <Field
              label="Gap between appointments (minutes)"
              type="number"
              min="0"
              max="180"
              step="1"
              value={v.bufferMinutes}
              onChange={(e) => change("bufferMinutes", Number(e.target.value))}
            />
            <p className="field-hint">
              A 15-minute gap is set by default for packing and travel. Increase
              it for on-location work; existing bookings do not move.
            </p>
            <Field label="Bank / payment details">
              <textarea
                value={v.bankDetails}
                placeholder="Bank name\nAccount number\nAccount holder"
                maxLength={1000}
                onChange={(e) => change("bankDetails", e.target.value)}
              />
            </Field>
            <p className="field-hint">
              Copied onto new invoices and into WhatsApp messages. Existing
              invoices keep the payment details they were created with.
            </p>
          </section>
          <section className="panel padded">
            <span className="eyebrow">YOUR WEEKLY SCHEDULE</span>
            <h2>Make room for moments</h2>
            <div className="form-grid">
              <Field
                label="Opening time"
                type="time"
                step="1800"
                value={v.hoursStart}
                onChange={(e) => change("hoursStart", e.target.value)}
                required
              />
              <Field
                label="Closing time"
                type="time"
                step="1800"
                value={v.hoursEnd}
                onChange={(e) => change("hoursEnd", e.target.value)}
                required
              />
            </div>
            <label className="field">
              <span>Working days</span>
            </label>
            <div className="weekday-picker">
              {days.map((d, i) => (
                <button
                  type="button"
                  className={
                    "filter " + (v.openDays.includes(i) ? "active" : "")
                  }
                  key={d}
                  onClick={() =>
                    change(
                      "openDays",
                      v.openDays.includes(i)
                        ? v.openDays.filter((n) => n !== i)
                        : [...v.openDays, i],
                    )
                  }
                >
                  {d}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
      <div className="settings-save">
        <p>Changes update your booking page immediately.</p>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save studio settings"}
          <Check size={17} />
        </Button>
      </div>
    </form>
  );
}

setInterfaceLanguage(location.pathname.startsWith("/studio"));
createRoot(document.getElementById("root")).render(<App />);
