import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, ArrowRight, MapPin, Menu, Flower2, Download, MessageCircle, LockKeyhole } from "lucide-react";
import { bookingMessage, clientLanguageQuery, localize, LanguagePicker, setInterfaceLanguage, t } from "./i18n.jsx";
import { bookingPolicy, currentBookingNote, engagementCategory, packageExclusions, rienCatalog } from "../shared/catalog.js";
import { api, money, dateLabel, durationLabel, whatsapp, validWhatsApp, messageText, Logo, Button, fromTrigger, Modal, variantLabel } from "./ui-shared.jsx";
import Portfolio, { Portrait } from "./portfolio.jsx";

const PriceGuide = lazy(() => import("./price-guide.jsx"));
const Studio = lazy(() => import("./studio.jsx"));
const BookingModal = lazy(() => import("./booking.jsx").then(({ BookingModal }) => ({ default: BookingModal })));
const PublicInvoice = lazy(() => import("./public-invoice.jsx"));
const PublicBooking = lazy(() => import("./public-booking.jsx"));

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
    return (
      <Suspense fallback={<p className="loading" role="status">{t("Opening your invoice…")}</p>}>
        <PublicInvoice token={path.split("/")[2]} />
      </Suspense>
    );
  if (path.startsWith("/booking/"))
    return (
      <Suspense fallback={<p className="loading" role="status">{t("Loading your private booking status…")}</p>}>
        <PublicBooking token={path.split("/")[2]} />
      </Suspense>
    );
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
  const recentBookings = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem("rien-bookings") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  })();
  const bridalFrom = groups.get("The Bride")?.reduce((lowest, item) => Math.min(lowest, item.price), Infinity);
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
    const smooth = event.detail > 0 && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    section.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "instant" });
    section.querySelector("h2")?.focus({ preventScroll: true });
  }
  return localize(
    <div className="client-app editorial">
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
                    Your moment,{" "}
                    <span className="head-turn">beautifully made.</span>
                  </>
                ) : (
                  s.tagline
                )}
              </h1>
              <p className="hero-lede">
                Makeup that celebrates you. From life’s biggest days to
                just-because moments, find your look and leave the rest to us.
              </p>
              <div className="hero-actions">
                <a href="#services" className="button" onClick={followSection}>
                  Explore services <ArrowUpRight size={18} />
                </a>
                <a href="#the-looks" className="hero-work-link" onClick={followSection}>Discover the looks <ArrowRight size={17} /></a>
              </div>
              <p className="hero-location">
                <MapPin size={16} aria-hidden="true" />
                <span>{s.location}</span>
              </p>
            </div>
            <figure className="hero-visual">
              <Portrait name="the-bride" alt="Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" hero />
              <figcaption className="hero-caption">
                <span>The Bride</span>
                {bridalFrom && <span>{t("From")} {money(bridalFrom, s.currency)}</span>}
              </figcaption>
            </figure>
          </div>
        </section>
        <Portfolio />
        <section className="services-section container" id="services">
          <div className="section-heading">
            <div>
              <h2 tabIndex={-1}>
                A look for <span className="head-turn">every occasion.</span>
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
                const stockDescriptionIds = new Set(variants.filter((variant) => rienCatalog.some((item) =>
                  item.category === key && item.name === variant.name && item.description === variant.description,
                )).map((item) => item.id));
                const allStock = quotes.length > 0 && stockDescriptionIds.size === variants.length;
                const exclusions = allStock ? t(packageExclusions[key === "The Bride" ? "bridal" : "standard"]) : null;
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
                        {variants.map((item) => {
                          const showDescription = item.id === service.id || !stockDescriptionIds.has(item.id);
                          const description = showDescription ? t(item.description) : null;
                          const rowDescription = description && exclusions ? description.replace(` ${exclusions} `, " ") : description;
                          return (
                            <li key={item.id}>
                              <div className="service-variant-summary">
                                <span>{variantLabel(item)}</span>
                                <span>
                                  {money(item.price, s.currency)}
                                  <small>{durationLabel(item.duration)}</small>
                                </span>
                              </div>
                              {rowDescription && <p className="service-variant-description">{rowDescription}</p>}
                            </li>
                          );
                        })}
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

        <figure className="plate">
          <Portrait name="pearl-detail" alt="Shimmering eye makeup and rose lips with an ivory hijab" />
        </figure>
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
        </section>
        <section className="experience-section" id="how-it-works">
          <div className="container">
            <div className="experience-intro">
              <h2 tabIndex={-1}>
                Your next glow,{" "}
                <span className="head-turn">in three little steps.</span>
              </h2>
              <p>
                We believe booking your makeup should feel as good as the
                finished look.
              </p>
            </div>
            <div className="steps">
              {[
                [
                  "Find your look",
                  "Explore the menu and choose the service that feels right for your occasion.",
                ],
                [
                  "Make it a date",
                  "See live availability and request the time that works for you.",
                ],
                [
                  "Leave it to us",
                  "We’ll confirm your appointment. All you need to do is look forward to it.",
                ],
              ].map(([title, copy]) => (
                <p className="step" key={title}>
                  <strong>{title}.</strong> {copy}
                </p>
              ))}
            </div>
          </div>
        </section>
        {recentBookings.length > 0 && (
          <section className="container recent-bookings">
            <h2>Your recent requests on this device</h2>
            <p className="muted">
              Keep your private status link to check your booking or request a
              change.
            </p>
            {recentBookings.map((b) => (
              <a
                className="button secondary small"
                key={b.token}
                href={"/booking/" + b.token + clientLanguageQuery}
              >
                {b.service} · {dateLabel(b.date)} · {b.id}
              </a>
            ))}
          </section>
        )}
        <section className="contact-band container">
          <figure className="contact-photo">
            <Portrait name="final-touch" alt="A brush applying the finishing touches to luminous makeup" />
          </figure>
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
      <div className="booking-bar">
        <a href="#services" className="button" onClick={followSection}>
          Book your moment <ArrowUpRight size={17} />
        </a>
      </div>
      <footer className="footer-band">
        <div className="client-footer container">
          <div className="footer-mark">
            <Logo name={s.businessName} />
            <span>Made with care. Worn with confidence.</span>
          </div>
          <nav className="footer-index" aria-label="Footer">
            <div>
              <h2>Our services</h2>
              <ul>
                {categories.slice(1).map((key) => (
                  <li key={key}><a href="#services" onClick={(e) => { setCategory(key); followSection(e); }}>{key}</a></li>
                ))}
              </ul>
            </div>
            <div>
              <h2>Pricelists</h2>
              <ul>
                {priceGuides.map((guide) => (
                  <li key={guide.key}><a href={`/pricelists/${guide.key}${clientLanguageQuery}`}>{guide.title}</a></li>
                ))}
              </ul>
            </div>
            <div>
              <h2>Studio</h2>
              <ul>
                <li>{s.location}</li>
                <li>
                  <a
                    href="/studio"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate("/studio");
                    }}
                  >
                    Studio login <LockKeyhole size={13} />
                  </a>
                </li>
              </ul>
            </div>
          </nav>
        </div>
      </footer>
      {selected && (
        <Suspense fallback={
          <Modal title={t("Checking availability…")} onClose={() => setSelected(null)} pending />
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

setInterfaceLanguage(location.pathname.startsWith("/studio"));

Promise.all([...document.querySelectorAll("[data-catalog-style]")].map(async (sheet) => {
  if (!sheet.sheet && document.readyState !== "complete") {
    await new Promise((resolve) => {
      sheet.addEventListener("load", resolve, { once: true });
      sheet.addEventListener("error", resolve, { once: true });
      window.addEventListener("load", resolve, { once: true });
    });
  }
  sheet.media = "all";
})).then(() => createRoot(document.getElementById("root")).render(<App />));
