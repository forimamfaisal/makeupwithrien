import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, ChevronDown, MapPin, Flower2, MessageCircle, LockKeyhole, Menu, X, Pause, Play, CalendarDays, ReceiptText, Sparkles, ClipboardPaste } from "./icons.jsx";
import { bookingMessage, clientLanguage, clientLanguageQuery, localize, LanguagePicker, setInterfaceLanguage, t } from "./i18n.jsx";
import PageHead from "./page-head.jsx";
import { bookingPolicy, currentBookingNote, engagementCategory, packageExclusions, rienCatalog } from "../shared/catalog.js";
import { api, money, dateLabel, durationLabel, whatsapp, validWhatsApp, messageText, Logo, Button, fromTrigger, Modal, variantLabel } from "./ui-shared.jsx";
import Portfolio from "./portfolio.jsx";
import { Lookbook } from "./lookbook.jsx";
import HeroPhotographs, { usePackageHero } from "./package-hero.jsx";
import { OrbitHero } from "./components/ui/orbit-cards-hero.tsx";
import HomeGallery from "./home-gallery.jsx";
import CampaignHeadline from "./campaign-headline.jsx";
import EditorialHeading from "./editorial-heading.jsx";
import SilkBackdrop from "./silk-backdrop.jsx";
import useCampaignMotion from "./campaign-motion.js";
import { setStudioManifest } from "./studio-install.js";
import "./fonts.css";
import "./homepage.css";
import "./campaign.css";
import "./rose-gold.css";

const PriceGuide = lazy(() => import("./price-guide.jsx"));
const VitraCatalog = lazy(() => import("./vitra-catalog.jsx"));
const Studio = lazy(() => import("./studio.jsx"));
const BookingModal = lazy(() => import("./booking.jsx").then(({ BookingModal }) => ({ default: BookingModal })));
const PublicInvoice = lazy(() => import("./public-invoice.jsx"));
const PublicBooking = lazy(() => import("./public-booking.jsx"));
const TubelightNav = lazy(() => import("./components/ui/tubelight-navbar.tsx")
  .then(({ NavBar }) => ({ default: NavBar }), () => ({ default: () => null })));

const phoneNav = [
  { name: "Top", url: "#main-content", icon: Flower2 },
  { name: "Packages", url: "#services", icon: CalendarDays },
  { name: "Pricelists", url: "#pricelists", icon: ReceiptText },
  { name: "The looks", url: "#the-looks", icon: Sparkles },
  { name: "How to book", url: "#how-it-works", icon: ClipboardPaste },
];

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
    setStudioManifest(url.pathname);
    setRoute(url);
    if (scroll) window.scrollTo(0, 0);
  }
  useEffect(() => {
    const fn = () => {
      restoreClientFocus.current = location.pathname === "/";
      setInterfaceLanguage(location.pathname.startsWith("/studio"));
      setStudioManifest(location.pathname);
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
  return <>
    {createPortal(<PageHead path={path} lang={clientLanguage} />, document.head)}
    <RouteContent path={path} search={search} data={data} publicStatus={publicStatus}
      refresh={refresh} navigate={navigate} restoreClientFocus={restoreClientFocus} />
  </>;
}

function RouteContent({ path, search, data, publicStatus, refresh, navigate, restoreClientFocus }) {
  if (path.startsWith("/invoice/"))
    return (
      <Suspense fallback={<p className="loading" role="status">{t("Opening your invoice…")}</p>}>
        <PublicInvoice key={path} token={path.split("/")[2]} />
      </Suspense>
    );
  if (path.startsWith("/booking/"))
    return (
      <Suspense fallback={<p className="loading" role="status">{t("Loading your private booking status…")}</p>}>
        <PublicBooking key={path} token={path.split("/")[2]} />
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
      <div className="loading studio-loading">
        <Flower2 size={36} aria-hidden="true" />
        <h2>We couldn’t load the studio.</h2>
        <Button type="button" onClick={refresh}>Try again</Button>
      </div>,
    );
  if (!data && publicStatus === "initial" && document.getElementById("catalog-startup")) return null;
  if (!data && path.startsWith("/studio"))
    return localize(
      <div className="loading studio-loading">
        <Flower2 size={36} aria-hidden="true" />
        <p role="status">Opening Studio…</p>
      </div>,
    );
  return path.startsWith("/studio") ? (
    <Suspense fallback={<p className="loading studio-loading" role="status">Opening Studio…</p>}>
      <Studio publicData={data} refreshPublic={refresh} navigate={navigate} />
    </Suspense>
  ) : (
    <Client data={data} status={publicStatus} retry={refresh} navigate={navigate} search={search} restoreFocus={restoreClientFocus} />
  );
}

const defaultLocation = "By appointment · Studio & on-location";
const priceGuides = [
  { key: "bride", title: "The Bride, Engagement and The Family", shortTitle: "The Bride" },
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
    settings: { businessName: "byriendiaa", tagline: "Your moment, beautifully made.", location: defaultLocation },
    services: [],
  };
  const catalogNote = currentBookingNote(s.bookingNote);
  const [selected, setSelected] = useState(null),
    [menu, setMenu] = useState(false);
  const heading = useRef(null);
  const headerRef = useRef(null);
  const menuToggle = useRef(null);
  const [phone, setPhone] = useState(() => matchMedia("(width < 768px)").matches);
  const [pastHero, setPastHero] = useState(false);
  const hero = usePackageHero(services, !pastHero && !menu && !selected, data?.portfolio?.find(item => item.hero));
  const params = new URLSearchParams(search);
  const orbit = params.get("hero") !== "classic";
  const pricing = params.get("pricing") === "classic" ? "classic" : "vitra";
  const roseGold = orbit || pricing === "vitra";
  const vitra = pricing === "vitra" && services.length > 0;
  const Hero = orbit ? OrbitHero : "section";
  let recentBookings = [];
  try {
    const stored = JSON.parse(localStorage.getItem("rien-bookings") || "[]");
    if (Array.isArray(stored)) recentBookings = stored.filter((b) => b && b.token);
  } catch {
    recentBookings = [];
  }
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
  const category = params.get("service");
  const currentCategory = groups.has(category) ? category : "All services";
  const campaignRoot = useCampaignMotion(data, currentCategory, roseGold && hero.paused);
  useEffect(() => {
    const root = campaignRoot.current;
    const hero = root.querySelector(".bridal-hero");
    const syncHeaderHeight = () => {
      root.style.setProperty("--campaign-header-height", `${headerRef.current.getBoundingClientRect().height}px`);
    };
    const headerObserver = new ResizeObserver(syncHeaderHeight);
    headerObserver.observe(headerRef.current);
    syncHeaderHeight();
    const observer = new IntersectionObserver(([entry]) => {
      setPastHero(entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(hero);
    return () => { observer.disconnect(); headerObserver.disconnect(); };
  }, [campaignRoot]);
  const heroService = hero.slide.service;
  function selectCategory(next) {
    const url = new URL(location.href);
    if (next === "All services") url.searchParams.delete("service");
    else url.searchParams.set("service", next);
    navigate(url, { scroll: false });
  }
  useEffect(() => {
    document.getElementById("catalog-startup")?.remove();
    if (restoreFocus.current) {
      restoreFocus.current = false;
      heading.current?.focus({ preventScroll: true });
    }
    const id = location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [restoreFocus]);
  useEffect(() => {
    const media = matchMedia("(width < 768px)");
    function update() {
      setPhone(media.matches);
      if (media.matches) setMenu(false);
    }
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const mq = window.matchMedia("(min-width: 1101px)");
    const onPointerDown = (e) => {
      if (!headerRef.current?.contains(e.target)) setMenu(false);
    };
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setMenu(false);
      menuToggle.current?.focus();
    };
    const onMedia = () => {
      if (mq.matches) setMenu(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    mq.addEventListener("change", onMedia);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      mq.removeEventListener("change", onMedia);
    };
  }, [menu]);
  function openStudio(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setMenu(false);
    navigate(event.currentTarget.href);
  }
  function followSection(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const hash = event.currentTarget.hash;
    const section = document.getElementById(hash.slice(1));
    if (!section) return;
    event.preventDefault();
    if (location.hash !== hash) history.pushState({}, "", hash);
    setMenu(false);
    const smooth = event.detail > 0 && !navigator.connection?.saveData && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    section.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "instant" });
    (section.id === "main-content" ? section : section.querySelector("h2"))?.focus({ preventScroll: true });
  }
  return localize(
    <div className={roseGold ? "client-app rose-gold" : "client-app"} ref={campaignRoot}>
      <header ref={headerRef} data-past-hero={pastHero} data-orbit={orbit || undefined}>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <div className="client-header container">
          <a
            href={`/${clientLanguageQuery}`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              setMenu(false);
              navigate(e.currentTarget.href);
            }}
            aria-label="Home"
          >
            <Logo name={s.businessName} tone={orbit || pastHero || menu ? "dark" : "light"} />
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
            {menu ? <X size={24} /> : <Menu size={24} />}
          </button>
          <nav id="booking-navigation" className={menu ? "open" : ""}>
            <a href="#services" onClick={followSection}>
              Packages & prices
            </a>
            <a href="#the-looks" onClick={followSection}>
              The looks
            </a>
            <a href="#pricelists" onClick={followSection}>
              Pricelists
            </a>
            <a href="#how-it-works" onClick={followSection}>
              How to book
            </a>
            <a href="/studio" className="text-button" onClick={openStudio}>
              Studio login <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <LanguagePicker className="menu-language" />
          </nav>
          <LanguagePicker className="header-language" hideLabel />
          <a href="#services" className="button small header-book" onClick={followSection}>
            Check dates
          </a>
        </div>
      </header>
      {phone && <Suspense fallback={null}><TubelightNav items={phoneNav} header={headerRef} onNavigate={followSection} /></Suspense>}
      <main id="main-content" tabIndex={-1}>
        <Hero className="bridal-hero" aria-labelledby="gallery-heading"
          {...(orbit ? { labels: hero.slides.map((slide) => t(slide.category)),
            staticRing: !hero.eligible, playing: !hero.paused && !pastHero && !menu && !selected } : {})}
          onFocusCapture={(event) => {
          if (!event.target.closest(".silk-motion-toggle")) hero.setPaused(true);
        }}>
          <HeroPhotographs hero={hero} />
          <div className="bridal-hero-content container">
            <div className="gallery-intro">
              <h1 id="gallery-heading" ref={heading} tabIndex={-1}>
                <CampaignHeadline text={s.tagline} />
              </h1>
              {orbit && <p className="orbit-location">In studio or at your location</p>}
            </div>
            <div className="bridal-hero-bottom">
              {heroService ? <button className="button hero-book" type="button"
                onClick={fromTrigger(() => setSelected(heroService))}>
                Check dates <ArrowUpRight size={18} aria-hidden="true" />
              </button> : <a className="button hero-book" href="#services" onClick={followSection}>
                Check dates <ArrowUpRight size={18} aria-hidden="true" />
              </a>}
              {orbit && <a className="orbit-looks" href="#the-looks" onClick={followSection}>The looks</a>}
              <div className="hero-package"><span>{hero.slide.category}</span>
                {heroService && <p>{t("From")} {money(heroService.price, s.currency)}</p>}
              </div>
              {hero.eligible && <button className="silk-motion-toggle" type="button"
                aria-label={t(hero.paused ? "Resume animation" : "Pause animation")}
                title={t(hero.paused ? "Resume animation" : "Pause animation")}
                onClick={() => hero.setPaused((current) => !current)}>
                {hero.paused ? <Play size={18} /> : <Pause size={18} />}
              </button>}
            </div>
          </div>
        </Hero>
        <section className="gallery-opening" aria-label={t("The looks")}>
          <div className="silk-intro">
            <SilkBackdrop paused={hero.paused} roseGold={roseGold} />
            <div className="container"><p><EditorialHeading text="Makeup by Rien for brides, graduations and special occasions, in the studio or at your location in South & Central Jakarta." /></p></div>
          </div>
          <div className="container">
            <HomeGallery groups={groups} currency={s.currency} languageQuery={clientLanguageQuery}
              onChoose={(service, event) => fromTrigger(() => setSelected(service))(event)} />
          </div>
        </section>
        <section className={`services-section container${vitra ? " vt-stage" : ""}`} id="services" data-pricing={pricing}>
          <div className="section-heading">
            <div>
              <h2 tabIndex={-1}>
                <EditorialHeading text="Packages & prices" />
              </h2>
            </div>
            <p className="service-location"><MapPin size={16} aria-hidden="true" /> {s.location}</p>
          </div>
          {!data ? (
            <div className="catalog-status" data-state={status} aria-busy={status !== "error"}>
              <p role={status === "error" ? "alert" : "status"}>
                {status === "error"
                  ? "Current prices and dates are unavailable. You can still browse Rien’s looks and original pricelists."
                  : "Loading current prices and dates…"}
              </p>
              <div className="catalog-status-actions">
                {status === "error" && <Button type="button" onClick={retry}>Try again</Button>}
                <a className="button secondary small" href="#pricelists" onClick={followSection}>Original pricelists</a>
              </div>
            </div>
          ) : <>
          <div className="filter-row">
            {vitra && <select className="vt-category" aria-label={t("Packages & prices")} value={currentCategory}
              onChange={event => selectCategory(event.target.value)}>
              {categories.map(c => <option key={c} value={c}>{c === engagementCategory ? "Engagement & family" : c}</option>)}
            </select>}
            <div className="category-tabs" role="group" aria-label="Packages & prices">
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
          {vitra ? <Suspense fallback={<p role="status">{t("Loading current prices and dates…")}</p>}>
            <VitraCatalog groups={groups} category={currentCategory} currency={s.currency}
              guideQuotes={guideQuotes} onChoose={setSelected} />
          </Suspense> : <div className="service-grid">
            {[...groups]
              .filter(([key]) => currentCategory === "All services" || key === currentCategory)
              .map(([key, variants]) => {
                const service = variants.reduce((lowest, item) =>
                  item.price < lowest.price ? item : lowest,
                );
                const quotes = Object.hasOwn(guideQuotes, key) ? guideQuotes[key] : [];
                const allStock = quotes.length > 0 && variants.every((variant) => rienCatalog.some((item) =>
                  item.category === key && item.name === variant.name && item.description === variant.description,
                ));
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
                          const description = t(item.description);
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
                                  Check dates
                                </button>
                              </div>
                              {rowDescription && <details className="package-detail">
                                <summary>
                                  {t("Package details")}<ChevronDown size={16} aria-hidden="true" />
                                </summary>
                                <p className="service-variant-description">{rowDescription}</p>
                              </details>}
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
          </div>}
          <p className="booking-note">
            {bookingMessage("policy")}
            {catalogNote && catalogNote !== bookingPolicy && (
              <>
                <br />
                {catalogNote}
              </>
            )}
          </p>
          {vitra && <a className="vt-credit" href="https://www.openstreetmap.org/copyright"
            target="_blank" rel="noreferrer">&copy; OpenStreetMap contributors</a>}
          </>}
        </section>

        <div className="pricelist-band">
          <section className="container pricelist-section" id="pricelists">
            <div className="section-heading">
              <div>
                <h2 tabIndex={-1}><EditorialHeading text="Rien’s pricelists." /></h2>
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
        </div>
        {!!data?.portfolio?.length && <Lookbook items={data.portfolio} services={services}
          choose={(service,event) => fromTrigger(() => setSelected(service))(event)} />}
        <Portfolio />
        <section className="experience-section" id="how-it-works">
          <div className="container">
            <div className="experience-intro">
              <h2 tabIndex={-1}><EditorialHeading text="How to book" /></h2>
            </div>
            <div className="steps">
              {[
                [
                  "01",
                  "Choose your package",
                  "Compare per-person prices and pick the package for your occasion.",
                ],
                [
                  "02",
                  "Request a time",
                  "Choose a date and time, then enter your details. A request doesn’t reserve the slot. Wait for Rien to check availability and send the total, including any travel fee, before you pay.",
                ],
                [
                  "03",
                  "Pay after Rien’s quote",
                  "Pay a 50% deposit and settle the balance at least seven days before your appointment. If your appointment is seven days away or sooner, pay in full. Rien confirms your booking after checking the payment.",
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
          {recentBookings.length > 0 ? (
            recentBookings.map((b) => (
              <a
                className="button secondary small"
                key={b.token}
                href={"/booking/" + b.token + clientLanguageQuery}
              >
                {b.service}, {dateLabel(b.date)} ({b.id})
              </a>
            ))
          ) : (
            <div className="recent-bookings-empty">
              <p>No requests saved on this device yet. Choose a service above to request a date.</p>
              <a className="button secondary small" href="#services" onClick={followSection}>Explore services</a>
            </div>
          )}
        </section>
        <section className="contact-band container">
          <div>
            <h2>Questions before you book?</h2>
            <p>
              Ask Rien about packages, group bookings or areas outside South &
              Central Jakarta.
            </p>
          </div>
          {validWhatsApp(s.phone) ? (
            <a
              className="button secondary"
              href={"https://wa.me/" + whatsapp(s.phone)}
              target="_blank"
              rel="noreferrer"
            >
              Chat with Rien on WhatsApp <MessageCircle size={17} aria-hidden="true" />
            </a>
          ) : (
            <a href="#services" className="button secondary" onClick={followSection}>
              Find your service
            </a>
          )}
        </section>
      </main>
      <footer className="footer-band">
        <section className="client-footer container" aria-label="Site directory">
          <header className="footer-identity">
            <a href="#main-content" onClick={followSection} aria-label="Back to top">
              <Logo name={s.businessName} />
            </a>
            <p>South & Central Jakarta</p>
          </header>
          <nav aria-labelledby="footer-explore">
            <h2 id="footer-explore">Explore</h2>
            <a href="#services" onClick={followSection}>Packages & prices</a>
            <a href="#the-looks" onClick={followSection}>The looks</a>
            <a href="#how-it-works" onClick={followSection}>How to book</a>
          </nav>
          <nav aria-labelledby="footer-pricelists">
            <h2 id="footer-pricelists">Pricelists</h2>
            {priceGuides.map(guide => (
              <a key={guide.key} href={`/pricelists/${guide.key}${clientLanguageQuery}`}>
                {guide.shortTitle || guide.title}
              </a>
            ))}
          </nav>
          <nav className="footer-social" aria-label="Social media">
            <h2>@byriendiaa</h2>
            <a href="https://www.instagram.com/byriendiaa/" target="_blank" rel="noopener noreferrer">
              Instagram <ArrowUpRight size={16} />
            </a>
            <a href="https://www.tiktok.com/@byriendiaa" target="_blank" rel="noopener noreferrer">
              TikTok <ArrowUpRight size={16} />
            </a>
          </nav>
          <p className="footer-credits">
            <small>&copy; {new Date().getFullYear()} Riendia Salma</small>
            <a href="/studio" onClick={openStudio}>Studio login <LockKeyhole size={14} /></a>
          </p>
        </section>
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
})).then(() => {
  // React owns the route metadata after the static HTML hands off to the app.
  document.head.querySelectorAll("[data-page-head]").forEach(node => node.remove());
  createRoot(document.getElementById("root")).render(<App />);
});
