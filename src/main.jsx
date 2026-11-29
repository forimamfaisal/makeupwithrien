import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, MapPin, Menu, Flower2, MessageCircle, LockKeyhole } from "lucide-react";
import { bookingMessage, clientLanguageQuery, localize, LanguagePicker, setInterfaceLanguage, t } from "./i18n.jsx";
import { bookingPolicy, currentBookingNote, engagementCategory, packageExclusions, rienCatalog } from "../shared/catalog.js";
import { api, money, dateLabel, durationLabel, whatsapp, validWhatsApp, messageText, Logo, Button, fromTrigger, Modal, variantLabel } from "./ui-shared.jsx";
import Portfolio from "./portfolio.jsx";
import HomeGallery from "./home-gallery.jsx";
import "./homepage.css";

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
    [publicStatus, setPublicStatus] = useState("initial");
  const [{ pathname: path, search }, setRoute] = useState(() => new URL(location.href));
  const restoreClientFocus = useRef(false);
  function navigate(next, { scroll = true } = {}) {
    const url = new URL(next, location.href);
    if (url.href !== location.href) history.pushState({}, "", url);
    restoreClientFocus.current = url.pathname === "/" && path !== "/";
    setInterfaceLanguage(url.pathname.startsWith("/studio"));
    setRoute(url);
    if (scroll) window.scrollTo(0, 0);
  }
  useEffect(() => {
    const fn = () => {
      restoreClientFocus.current = location.pathname === "/";
      setInterfaceLanguage(location.pathname.startsWith("/studio"));
      setRoute(new URL(location.href));
    };
    window.addEventListener("popstate", fn);
    return () => window.removeEventListener("popstate", fn);
  }, []);
  async function refresh() {
    setPublicStatus((status) => status === "initial" ? status : "loading");
    try {
      setData(await api("/public"));
      setPublicStatus("ready");
    } catch {
      setPublicStatus("error");
    }
  }
  const needsPublicData = !path.startsWith("/invoice/") && !path.startsWith("/booking/");
  useEffect(() => {
    if (needsPublicData) refresh();
  }, [needsPublicData]);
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
        <PriceGuide guide={path.split("/")[2]} data={data} status={publicStatus} retry={refresh} />
      </Suspense>
    );
  if (path.startsWith("/studio") && !data && publicStatus === "error")
    return localize(
      <div className="loading">
        <Flower2 size={36} aria-hidden="true" />
        <h2>We couldn’t load the studio.</h2>
        <Button onClick={refresh}>Try again</Button>
      </div>,
    );
  if (!data && publicStatus === "initial" && document.getElementById("catalog-startup")) return null;
  if (!data && path.startsWith("/studio"))
    return localize(
      <div className="loading">
        <Flower2 size={36} aria-hidden="true" />
        <p>Making room for a beautiful moment…</p>
      </div>,
    );
  return path.startsWith("/studio") ? (
    <Suspense fallback={<p className="loading" role="status">Opening Studio…</p>}>
      <Studio publicData={data} refreshPublic={refresh} navigate={navigate} />
    </Suspense>
  ) : (
    <Client data={data} status={publicStatus} retry={refresh} navigate={navigate} search={search} restoreFocus={restoreClientFocus} />
  );
}

const priceGuides = [
  { key: "bride", title: "The Bride, Engagement and The Family" },
  { key: "graduation", title: "The Graduation", subtitle: "For The Graduate and The Companion" },
  { key: "guest", title: "The Guest" },
  { key: "moment", title: "The Moments" },
];
const serviceGuideCovers = new Map([
  ["The Bride", "bride"],
  [engagementCategory, "bride"],
  ["The Graduate", "graduation"],
  ["The Companion", "graduation"],
  ["The Guest", "guest"],
  ["The Moments", "moment"],
]);
const serviceImageSize = "(max-width: 680px) 3.5rem, 10rem";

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
function Client({ data, status, retry, navigate, search, restoreFocus }) {
  const { settings: s, services, today } = data || {
    settings: { businessName: "byriendiaa", tagline: "Your moment, beautifully made.", location: "By appointment · Studio & on-location" },
    services: [],
  };
  const catalogNote = currentBookingNote(s.bookingNote);
  const [selected, setSelected] = useState(null),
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
  const category = new URLSearchParams(search).get("service");
  const currentCategory = groups.has(category) ? category : "All services";
  function selectCategory(next) {
    const url = new URL(location.href);
    if (next === "All services") url.searchParams.delete("service");
    else url.searchParams.set("service", next);
    navigate(url, { scroll: false });
  }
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
  const savedBookings = (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("rien-bookings") || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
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
        <div className="client-header container">
          <a
            href={`/${clientLanguageQuery}`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              navigate(e.currentTarget.href);
            }}
            aria-label="Home"
          >
            <Logo name={s.businessName} />
          </a>
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Toggle menu"
            aria-expanded={menu}
            aria-controls="booking-navigation"
            ref={menuToggle}
            onClick={() => setMenu(!menu)}
          >
            <Menu size={20} aria-hidden="true" />
            <span>Menu</span>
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
            <a
              href="/studio"
              className="text-button"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                navigate("/studio");
              }}
            >
              Studio login <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <a href="#services" className="button small menu-book" onClick={followSection}>
              Check dates
            </a>
            <LanguagePicker className="menu-language" />
          </nav>
          <LanguagePicker className="header-language" />
          <a href="#services" className="button small header-book" onClick={followSection}>
            Check dates
          </a>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="gallery-opening container" aria-labelledby="gallery-heading">
            <div className="gallery-intro">
              <h1 id="gallery-heading" ref={heading} tabIndex={-1}>
                {s.tagline}
              </h1>
              <p>Makeup by Rien in South & Central Jakarta, for weddings, graduations and special occasions.</p>
            </div>
            <HomeGallery groups={groups} currency={s.currency} languageQuery={clientLanguageQuery}
              onChoose={(service, event) => fromTrigger(() => setSelected(service))(event)} />
        </section>
        <section className="services-section container" id="services">
          <div className="section-heading">
            <div>
              <h2 tabIndex={-1}>
                Our services
              </h2>
            </div>
            <p className="service-location"><MapPin size={16} aria-hidden="true" /> {s.location}</p>
          </div>
          {!data ? (
            <div className="catalog-status">
              <p role="status">{status === "error"
                ? "Current prices and dates are unavailable. You can still browse Rien’s looks and original pricelists."
                : "Loading current prices and dates…"}</p>
              {status === "error" && <Button onClick={retry}>Try again</Button>}
              <a href="#pricelists" onClick={followSection}>Original pricelists</a>
            </div>
          ) : <>
          <div className="filter-row">
            <div className="category-tabs" role="group" aria-label="Our services">
              {categories.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={currentCategory === c ? "filter active" : "filter"}
                  aria-pressed={currentCategory === c}
                  onClick={() => selectCategory(c)}
                >
                  {c === engagementCategory ? "Engagement & family" : c}
                </button>
              ))}
            </div>
            <span className="currency-note">Prices in {s.currency}</span>
          </div>
          <div className="service-grid">
            {[...groups]
              .filter(([key]) => currentCategory === "All services" || key === currentCategory)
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
                const cover = serviceGuideCovers.get(key);
                return (
                  <article className="service-card" key={key}>
                    <div className="service-bottom">
                      <h3>{key}</h3>
                      <strong>
                        <small>{t("From")} </small>
                        {money(service.price, s.currency)}
                      </strong>
                      <button
                        type="button"
                        className="service-group-book"
                        onClick={fromTrigger(() => setSelected(service))}
                        aria-label={messageText("Check dates for {service}", { service: key })}
                      >
                        Check dates
                      </button>
                      {cover && (
                        <div className="service-art">
                          <GuideCover guide={cover} size={serviceImageSize} />
                        </div>
                      )}
                    </div>
                    <div className="service-content">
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
                                <button
                                  type="button"
                                  className="button small service-variant-book"
                                  onClick={fromTrigger(() => setSelected(item))}
                                  aria-label={`${t("Check dates")}: ${t(key)}, ${t(variantLabel(item))}`}
                                >
                                  Select
                                </button>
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
          </>}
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
                    {t("Read pricelist")}
                  </a>
                  <a href={`/pricelists/${guide.key}.pdf`} download aria-label={`${t("Download PDF")}: ${guide.title}`}>
                    {t("Download PDF")}
                  </a>
                </div>
              </article>
            ))}
          </div>
          <p className="booking-note">
            {bookingMessage("policy")}
          </p>
        </section>
        <Portfolio />
        <section className="experience-section" id="how-it-works">
          <div className="container">
            <div className="experience-intro">
              <h2 tabIndex={-1}>How to book</h2>
            </div>
            <div className="steps">
              {[
                [
                  "01",
                  "Choose a package",
                  "Review current packages, inclusions, and starting prices for your occasion.",
                ],
                [
                  "02",
                  "Request a date",
                  "Check open times, enter your makeup location, and send an appointment request.",
                ],
                [
                  "03",
                  "Confirm with deposit",
                  "Rien checks availability, quotes transport separately, and confirms after receiving the 50% deposit (or full payment within 7 days).",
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
        {savedBookings.length > 0 && (
          <section className="container recent-bookings">
            <h2>Your recent requests on this device</h2>
            <p className="muted">
              Keep your private status link to check your booking or request a
              change.
            </p>
            {savedBookings.map((b) => (
              <a
                className="button secondary small"
                key={b.token}
                href={"/booking/" + b.token + clientLanguageQuery}
              >
                {b.service}, {dateLabel(b.date)} ({b.id})
              </a>
            ))}
          </section>
        )}
        <section className="contact-band container">
          <div>
            <h2>Custom bookings & inquiries</h2>
            <p>
              For bridal trials, larger groups, or custom schedules, message Rien with your date and location.
            </p>
          </div>
          {validWhatsApp(s.phone) ? (
            <a
              className="button secondary"
              href={"https://wa.me/" + whatsapp(s.phone)}
              target="_blank"
              rel="noreferrer"
            >
              Message Rien on WhatsApp <MessageCircle size={17} aria-hidden="true" />
            </a>
          ) : (
            <a href="#services" className="button secondary" onClick={followSection}>
              View services
            </a>
          )}
        </section>
      </main>
      <footer className="footer-band">
        <div className="client-footer container">
          <Logo name={s.businessName} />
          <span>South & Central Jakarta · By appointment</span>
          <a
            href="/studio"
            onClick={(e) => {
              e.preventDefault();
              navigate("/studio");
            }}
          >
            Studio login <LockKeyhole size={13} aria-hidden="true" />
          </a>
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
