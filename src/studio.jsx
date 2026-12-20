import React, { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Clock, ArrowUpRight, ArrowRight, ArrowLeft, CalendarDays, MapPin, Check, Plus, X, LayoutDashboard, ReceiptText, SlidersHorizontal, Flower2, LogOut, CheckCircle2, Download, Copy, MessageCircle, Search, CircleDollarSign, Users, LockKeyhole, ExternalLink, Settings2, Sparkles, Pencil, BellRing, Mail, Ellipsis, Trash2, ClipboardPaste, ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, Smartphone } from "./icons.jsx";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { MobileNav } from "@astryxdesign/core/MobileNav";
import { Dialog } from "@astryxdesign/core/Dialog";
import { ScheduleCheck, StudioTheme, useStepFeedback } from "./studio-workflow.jsx";
import { bookingMessage, clientLanguage, clientText, t } from "./i18n.jsx";
import { getStored, setStored } from "./storage.js";
import { addDays, DEFAULT_STUDIO_TIMEZONE, todayAtStudio } from "../shared/studio-time.js";
import { tomorrowJobs } from "../shared/studio-reminder-schedule.js";
import { calendarDetails } from "../shared/booking-calendar.js";
import { api, money, dateLabel, indonesianDateLabel, timezoneLabel, durationLabel, whatsapp, validWhatsApp, Logo, Button, Field, MoneyField, Badge, Empty, fromTrigger, Modal } from "./ui-shared.jsx";
import { BookingModal, BookingLocationFields } from "./booking.jsx";
import { CollaborationFields, CollaborationSchedule, TaxReferenceEditor, collaborationPayload, emptyCollaboration } from "./collaboration.jsx";
import { InvoicePaper, InvoicePaymentHistory, invoiceCancellationNotice } from "./invoice-paper.jsx";
import { StudioMonthCalendar, GoogleCalendarSync } from "./studio-calendar.jsx";
import { GoogleSheetsCopy } from "./studio-sheets.jsx";
import { offsetBookingTime } from "./studio-booking-time.js";
import { balanceDeadline, invoicePayment, moneyAlerts, monthHistory, paymentToConfirm } from "../shared/money-alerts.js";
import { invoiceTotal } from "../shared/invoice-lines.js";
import { expenseCategories } from "../shared/expenses.js";
import { PaymentTerms } from "./invoice-terms.jsx";
import { TransferReview } from "./invoice-transfer.jsx";
import { InvoiceDocuments } from "./invoice-documents.jsx";
import { appointmentReminderText, bookingFollowUpText, invoiceDraftText, paymentReminderText, paymentThanksText } from "./studio-whatsapp.js";
import { BrandBook, ClientBook, Kit, Messages, PreparationGuides } from "./studio-collection.jsx";
import { Briefing, CalendarViews, Insights, PlannerOptions } from "./studio-planner.jsx";
import { StudioSearch } from "./studio-search.jsx";
import { activeInvoice, earned, linkedProfile, notifications } from "./studio-records.js";
import "./studio-tools.css";

const StudioPortfolio = React.lazy(() => import("./studio-photos.jsx").then(module => ({ default: module.StudioPortfolio })));
const StudioLedger = React.lazy(() => import("./studio-ledger.jsx"));
const StudioAppSettings = React.lazy(() => import("./studio-app-settings.jsx"));
const WhatsAppBooking = React.lazy(() => import("./whatsapp-booking-form.jsx").then(module => ({ default:module.WhatsAppBooking })));

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const sections = [
  [Clock, "Today", "today"],
  [LayoutDashboard, "Overview", "overview"],
  [ClipboardPaste, "Bookings", "bookings"],
  [CalendarDays, "Calendar", "calendar"],
  [Users, "Clients", "clients"],
  [MessageCircle, "Messages", "messages"],
  [ReceiptText, "Invoices", "invoices"],
  [Mail, "Brands", "brands"],
  [CircleDollarSign, "Income", "income"],
  [FileSpreadsheet, "Insights", "insights"],
  [Sparkles, "Services", "services"],
  [Flower2, "Portfolio", "portfolio"],
  [CheckCircle2, "Kit", "kit"],
  [SlidersHorizontal, "Availability", "availability"],
  [Settings2, "Settings", "settings"],
  [Smartphone, "App & reminders", "app-reminders"],
];
const sectionFromURL = (url) => sections.find(([, , slug]) => slug === url.searchParams.get("section"))?.[1];
const sectionSlug = (title) => sections.find(([, name]) => name === title)?.[2];
const primarySections = ["Today", "Bookings", "Calendar", "Invoices"];
const navigationGroups = {
  Workspace: ["Today", "Overview", "Bookings", "Calendar", "Clients", "Messages"],
  Business: ["Invoices", "Brands", "Income", "Insights"],
  Studio: ["Services", "Portfolio", "Kit", "Availability"],
  Preferences: ["Settings", "App & reminders"],
};

function StudioLinks({ page, links, compact, select, mobile, bookingAlerts, count }) {
  const storageKey = mobile ? "studio-mobile-groups" : "studio-nav-groups";
  const [folded, fold] = useState(() => getStored("localStorage",storageKey,"").split("|").filter(Boolean));
  useEffect(() => {
    fold(old => old.filter(name => !navigationGroups[name]?.includes(page)));
  }, [page]);
  return Object.entries(navigationGroups).map(([group,names]) => {
    const items = links.filter(([,title]) => names.includes(title) && !(mobile && primarySections.includes(title)));
    if (!items.length) return null;
    const open = compact || !folded.includes(group);
    return <React.Fragment key={group}>
      {!compact && <button className="nav-group" aria-expanded={open} onClick={() => {
        const next = open ? [...folded,group] : folded.filter(name => name !== group);
        fold(next);
        setStored("localStorage",storageKey,next.join("|"));
      }}>{group}{!open && items.some(([,name]) => name === page) && <em>{page}</em>}<ChevronDown size={15} /></button>}
      {open && items.map(([Icon,title]) => <button key={title} type="button"
        className={page === title ? "active" : undefined} title={title}
        aria-current={page === title ? "page" : undefined} onClick={() => select(title)}>
        <Icon size={19} />{title}
        {title === "Bookings" && bookingAlerts && <small aria-label={bookingAlerts}>{count > 99 ? "99+" : count}</small>}
      </button>)}
    </React.Fragment>;
  });
}
const emptyInvoice = (today) => ({
  payment_mode: "full",
  client: "",
  phone: "",
  email: "",
  description: "",
  amount: "",
  paid: "0",
  date: today,
  due: addDays(today, 7),
});
function bookingBill(b, today) {
  const deadline = balanceDeadline(b.date);
  return {
    ...emptyInvoice(today), booking_id: b.id, client: b.name, phone: b.phone, email: b.email,
    description: b.service_name, amount: String(b.price), appointment_date: b.date, appointment_time: b.time,
    appointment_address: b.address, booking_status: b.status, transport: String(b.transport_fee ?? ""),
    due: deadline > today ? deadline : today, payment_mode: deadline > today ? "deposit" : "full",
  };
}
function calendarLink(booking, settings) {
  const start = new Date(`${booking.date}T${booking.time}:00Z`);
  const end = new Date(start.getTime() + booking.duration * 60000);
  const format = (date) => date.toISOString().replace(/[-:]/g, "").slice(0, 15);
  const { summary, description, location } = calendarDetails(booking, settings.timezone);
  const details = [
    [`Ref: ${booking.id}`, `Klien: ${booking.name}`, booking.phone && `Telepon: ${booking.phone}`, booking.email && `Email: ${booking.email}`]
      .filter(Boolean).join("\n"),
    description,
    `Ditambahkan dari ${settings.businessName}. Perubahan dan pembatalan tidak tersinkron otomatis.`,
  ].filter(Boolean).join("\n\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: summary,
    dates: `${format(start)}/${format(end)}`,
    ctz: settings.timezone,
    details,
    location: location || settings.location,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

const systemDark = matchMedia("(prefers-color-scheme: dark)");
function subscribeAppearance(update) {
  systemDark.addEventListener("change", update);
  return () => systemDark.removeEventListener("change", update);
}

export default function Studio(props) {
  const [appearance, setAppearance] = useState(() => {
    const saved = getStored("localStorage", "studio-mode", "system");
    return saved === "light" || saved === "dark" ? saved : "system";
  });
  const prefersDark = useSyncExternalStore(subscribeAppearance, () => systemDark.matches);
  const dark = appearance === "system" ? prefersDark : appearance === "dark";
  function chooseAppearance(mode) {
    setStored("localStorage", "studio-mode", mode);
    setAppearance(mode);
  }
  return <StudioTheme dark={dark}>
    <Workspace {...props} dark={dark} appearance={appearance} chooseAppearance={chooseAppearance} />
  </StudioTheme>;
}

function Workspace({ publicData, refreshPublic, navigate, dark, appearance, chooseAppearance }) {
  const params = new URLSearchParams(location.search);
  const reminder = useRef({ section: params.get("reminder"), targetDate: params.get("date") });
  const agendaDate = (message) => message?.section === "jobs" &&
    /^\d{4}-\d{2}-\d{2}$/.test(message.targetDate) ? message.targetDate : null;
  const [googleCallback, setGoogleCallback] = useState(() => {
    const result = params.get("google");
    return params.get("section") === "settings" && ["connected", "error"].includes(result) ? result : null;
  });
  const [auth, setAuth] = useState(null),
    [data, setData] = useState(null),
    [page, setPage] = useState(() =>
      reminder.current.section === "jobs" ? "Today" : reminder.current.section === "payments" ? "Overview" :
        sectionFromURL(new URL(location.href)) ?? getStored("sessionStorage", "rien-studio-page", "Today"),
    ),
    [error, setError] = useState(""),
    [toast, setToast] = useState(null),
    [invoice, setInvoice] = useState(null),
    [newBooking, setNewBooking] = useState(false),
    [importBooking, setImportBooking] = useState(false),
    [service, setService] = useState(null),
    [viewInvoice, setViewInvoice] = useState(null),
    [bookingId, setBookingId] = useState(null),
    [editBooking, setEditBooking] = useState(null),
    [pendingReminder, setPendingReminder] = useState(null),
    [settingsDraft, setSettingsDraft] = useState({}),
    [settingsSaving, setSettingsSaving] = useState(false),
    [showMore, setShowMore] = useState(false),
    [reminderTarget, setReminderTarget] = useState(null),
    [jobDate, setJobDate] = useState(() => agendaDate(reminder.current));
  const heading = useRef(null);
  const [overlay, show] = useState("");
  const [expense, setExpense] = useState(null);
  const [focusClient, selectClient] = useState("");
  const [compact, collapse] = useState(() => getStored("localStorage","studio-rail","") === "compact");
  const importTrigger = useRef(null);
  const restoreImportFocus = useRef(false);
  const pageFromTabBar = useRef(null);
  const invoiceOpener = useRef(null);
  const lastReminder = useRef(null);
  const ready = !!data && !!auth?.authenticated;
  useEffect(() => {
    if (!ready) return;
    function shortcut(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.isComposing) {
        e.preventDefault();
        if (!document.querySelector('dialog[open],[role="dialog"]')) show("search");
        else if (overlay === "search") show("");
      }
    }
    window.addEventListener("keydown",shortcut);
    return () => window.removeEventListener("keydown",shortcut);
  }, [ready, overlay]);
  const settingsDirty = Object.keys(settingsDraft).length > 0;
  function changePage(title, fromTabBar = false) {
    if (title === "Today") setJobDate(null);
    setViewInvoice(null);
    setBookingId(null);
    const url = new URL(location.href);
    const current = sectionFromURL(url) ?? page;
    if (title !== current) {
      if (!sectionFromURL(url)) {
        url.searchParams.set("section", sectionSlug(current));
        history.replaceState(history.state, "", url);
      }
      url.searchParams.set("section", sectionSlug(title));
      history.pushState({}, "", url);
      if (fromTabBar) pageFromTabBar.current = title;
      setImportBooking(false);
    }
    setPage(title);
    setError("");
  }
  function openBooking(id) {
    changePage("Bookings");
    setBookingId(id);
  }
  function openInvoice(id, recordPayment = false) {
    invoiceOpener.current = document.activeElement;
    setViewInvoice({ id, recordPayment });
  }
  function closeInvoice() {
    setViewInvoice(null);
    requestAnimationFrame(() => {
      if (invoiceOpener.current?.isConnected) invoiceOpener.current.focus();
      else heading.current?.focus();
    });
  }
  useEffect(() => {
    const restoreSection = () => {
      if (!["/studio", "/studio/"].includes(location.pathname)) return;
      const title = sectionFromURL(new URL(location.href));
      if (!title || title === page) return;
      setBookingId(null);
      setImportBooking(false);
      setNewBooking(false);
      setInvoice(null);
      setService(null);
      setViewInvoice(null);
      setShowMore(false);
      setError("");
      setPage(title);
    };
    window.addEventListener("popstate", restoreSection);
    return () => window.removeEventListener("popstate", restoreSection);
  }, [page]);
  function openReminder({ section, targetDate }) {
    setPendingReminder(null);
    const title = section === "jobs" ? "Today" : "Overview";
    if (ready) changePage(title);
    else setPage(title);
    setJobDate(agendaDate({ section, targetDate }));
    setReminderTarget({ section, targetDate });
  }
  useEffect(() => {
    if (!navigator.serviceWorker) return;
    const receive = ({ data: message }) => {
      if (message?.type !== "studio-reminder" || !["jobs", "payments"].includes(message.section)) return;
      if (!ready) {
        const url = new URL(location.href);
        url.searchParams.set("reminder", message.section);
        const date = agendaDate(message);
        if (date) url.searchParams.set("date", date);
        else url.searchParams.delete("date");
        history.replaceState(history.state, "", url);
        openReminder(message);
      } else if (importBooking || settingsDirty || viewInvoice || document.querySelector("dialog[open]")) setPendingReminder(message);
      else openReminder(message);
    };
    navigator.serviceWorker.addEventListener("message", receive);
    return () => navigator.serviceWorker.removeEventListener("message", receive);
  }, [ready, importBooking, settingsDirty, viewInvoice, page]);
  useEffect(() => {
    if (!ready || !googleCallback) return;
    const url = new URL(location.href);
    url.searchParams.delete("section");
    url.searchParams.delete("google");
    history.replaceState(history.state, "", url);
  }, [ready, googleCallback]);
  useEffect(() => {
    document.title = `${ready ? page : "Studio"} | ${publicData.settings.businessName}`;
  }, [ready, page, publicData.settings.businessName]);
  useEffect(() => {
    if (!ready) return;
    const message = reminderTarget !== lastReminder.current ? reminderTarget : reminder.current;
    const sectionName = message?.section;
    if (sectionName === "jobs" || sectionName === "payments") {
      const section = sectionName === "jobs" ? (agendaDate(message) ? "today-jobs" : "today-reminders") : "money-alerts-title";
      const target = document.getElementById(section);
      target?.focus();
      target?.scrollIntoView();
      const url = new URL(location.href);
      url.searchParams.delete("reminder");
      url.searchParams.delete("date");
      url.searchParams.set("section", sectionSlug(sectionName === "jobs" ? "Today" : "Overview"));
      history.replaceState(history.state, "", url);
      reminder.current = null;
      lastReminder.current = reminderTarget;
    } else if (pageFromTabBar.current !== page) heading.current?.focus();
    else window.scrollTo(0, 0);
    pageFromTabBar.current = null;
  }, [ready, page, reminderTarget]);
  useEffect(() => {
    setStored("sessionStorage", "rien-studio-page", page);
    if (page !== "Today") setJobDate(null);
  }, [page]);
  useLayoutEffect(() => {
    if (importBooking || !restoreImportFocus.current) return;
    restoreImportFocus.current = false;
    importTrigger.current?.focus();
  }, [importBooking]);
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
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  function toastAfterAction() {
    const animate = document.documentElement.dataset.input === "pointer";
    return (message) => setToast((current) =>
      current?.message === message ? current : { message, animate },
    );
  }
  async function action(
    path,
    body,
    method = "POST",
    message = "Saved successfully",
    reportError = setError,
  ) {
    const showToast = toastAfterAction();
    try {
      const result = await api(path, body, method);
      await load();
      showToast(typeof message === "function" ? message(result) : message);
      return result || true;
    } catch (e) {
      reportError(e.message);
      return false;
    }
  }
  async function logout() {
    await api("/logout", {});
    show("");
    setExpense(null);
    selectClient("");
    setBookingId(null);
    setImportBooking(false);
    setSettingsDraft({});
    setData(null);
    setAuth({ ...auth, authenticated: false });
  }
  if (!auth || (auth.authenticated && !data))
    return (
      <main className="loading studio-loading">
        {error ? (
          <>
            <div role="alert">
              <h1>Studio couldn’t load.</h1>
              <p>Check your connection and try again.</p>
            </div>
            <Button
              type="button"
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
            <section className="studio-placeholder" aria-hidden="true"><i /><i /><i /></section>
            <p role="status">Opening your studio…</p>
          </>
        )}
      </main>
    );
  if (!auth.authenticated)
    return (
      <StudioLogin
        dark={dark}
        auth={auth}
        onLogin={load}
        navigate={navigate}
        name={publicData.settings.businessName}
      />
    );
  const s = data.settings,
    today = data.today;
  const alerts = notifications(data);
  const availableSections = sections.filter(([,name]) => data.tools || !["Clients","Messages","Kit","Portfolio","Brands"].includes(name));
  const commands = {
    paste:() => { changePage("Bookings"); setImportBooking(true); },
    page:changePage, booking:openBooking, viewInvoice:openInvoice, expense:setExpense,
    client:id => { selectClient(id); changePage("Clients"); },
    invoice:() => setInvoice(emptyInvoice(today)), newBooking:() => setNewBooking(true),
    notifications:() => show("alerts"), options:() => show("options"),
    appearance, chooseAppearance,
  };
  const selectedBooking = data.bookings.find((b) => b.id === bookingId);
  const currencyLocked = data.currencyLocked ?? Boolean(data.bookings.length || data.invoices.length || data.expenses.length);
  const pending = data.bookings.filter((b) => b.status === "pending").length;
  const changeCount = data.bookings.filter((b) => b.changeRequest).length;
  const bookingAlerts = [pending && `${pending} pending`, changeCount && `${changeCount} change ${changeCount === 1 ? "request" : "requests"}`].filter(Boolean).join(", ");
  function closeImport() {
    restoreImportFocus.current = true;
    setImportBooking(false);
  }
  function invoiceFromBooking(b, recordPayment = false) {
    const existing = data.invoices.find((i) => i.booking_id === b.id);
    if (existing) {
      openInvoice(existing.id, recordPayment);
      return;
    }
    if (b.status === "pending" && !b.deletedInvoice) setInvoice(bookingBill(b, today));
    else setEditBooking(data.bookings.find((item) => item.id === b.id));
  }
  return (
    <div data-compact={compact || undefined} className={page === "Today" ? "studio-app studio-app-today" : "studio-app"}>
      <aside className="sidebar" aria-label="Studio workspace">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
        >
          <Logo name={s.businessName} tone="light" />
        </a>
        <section className="studio-controls" aria-label="Workspace tools">
          <button className="collapse-rail" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"} title={compact ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!compact} onClick={() => {
            collapse(!compact); setStored("localStorage","studio-rail",compact ? "full" : "compact");
          }}>{compact ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>
          <button className="studio-find" title="Search Studio (Ctrl or Cmd + K)" aria-label="Search Studio" aria-keyshortcuts="Meta+k Control+k" onClick={() => show("search")}><Search size={18} /><strong>Search</strong><kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd></button>
          <button title="Notifications" aria-label={`Notifications (${alerts.length})`} onClick={commands.notifications}><BellRing size={19} />{alerts.length > 0 && <small>{alerts.length > 99 ? "99+" : alerts.length}</small>}</button>
          {!viewInvoice && !importBooking && (
            <button className="mobile-quick" aria-label="Quick actions" aria-haspopup="dialog" onClick={fromTrigger(() => show("quick"))}>
              <Plus size={20} aria-hidden="true" />
            </button>
          )}
        </section>
        <nav aria-label="Studio sections">
          <StudioLinks page={page} links={availableSections} compact={compact} select={changePage}
            bookingAlerts={bookingAlerts} count={pending+changeCount} />
        </nav>
        <div className="sidebar-bottom">
          <button type="button" className="text-button studio-personal" title="Quick actions and appearance" onClick={() => show("quick")}>
            <SlidersHorizontal size={17} /> Quick actions
          </button>
          <a href="/" className="text-button" title="Client booking page" onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate(event.currentTarget.href);
          }}>
            <ExternalLink size={17} aria-hidden="true" /> Client booking page
          </a>
          <button type="button" className="text-button" title="Sign out" onClick={logout}>
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </div>
      </aside>
      <main className="workspace">
        <div className="workspace-content">
          {viewInvoice && (
            <InvoiceDetail
              key={viewInvoice.id}
              recordPayment={viewInvoice.recordPayment}
              isOwner={Object.hasOwn(data, "calendarPath")}
              invoice={data.invoices.find((i) => i.id === viewInvoice.id)}
              settings={s}
              payments={(data.paymentHistory || data.payments).filter((p) => p.invoice_id === viewInvoice.id)}
              refunds={(data.refunds || []).filter(r => r.invoice_id === viewInvoice.id)}
              expenses={data.expenses.filter(e=>e.invoice_id===viewInvoice.id)}
              onClose={closeInvoice}
              origin={page}
              action={action}
              onEditInvoice={(item) => setInvoice(item)}
              onEditBooking={(bookingId) => setEditBooking(data.bookings.find((b) => b.id === bookingId))}
            />
          )}
          <div hidden={!!viewInvoice}>
          <div className="workspace-title" hidden={page === "Bookings" && (importBooking || !!selectedBooking)}>
            <div>
              <h1 ref={heading} tabIndex={-1}>{page}</h1>
              <p>
                {
                  {
                    Today: `${dateLabel(today, { weekday: "long", year: "numeric" })} · ${timezoneLabel(s.timezone)}`,
                    Overview:
                      "Review requests, upcoming appointments and unpaid balances.",
                    Bookings:
                      "Confirm requests, review schedule changes, and update client locations.",
                    Calendar: "Appointments, shoots and busy times.",
                    Clients: "Verified booking history, makeup preferences and private notes.",
                    Brands: "Business identity, brand contacts and campaign billing.",
                    Messages: "Prepare a WhatsApp draft in Indonesian or English.",
                    Insights: "Compare payments, bookings and outstanding balances.",
                    Portfolio: "Choose the portraits that appear on your booking page.",
                    Kit: "Stock levels, shopping and preparation for the next job.",
                    Invoices: "Track deposits, balances due, and WhatsApp invoice drafts.",
                    Income: "Recorded payments, studio expenses, and monthly totals.",
                    Services: "Manage service packages, pricing, duration, and menu visibility.",
                    Availability:
                      "Weekly studio hours and blocked dates.",
                    Settings: "Studio profile, timezone, booking buffer, and bank details.",
                    "App & reminders": "Install Studio and manage your notifications.",
                  }[page]
                }
              </p>
            </div>
            {page === "Today" && (
              <Button disabled={!data.services.some((item) => item.active)}
                onClick={fromTrigger(() => setNewBooking(true))}>
                <Plus size={17} /> Add booking
              </Button>
            )}
            {["Overview", "Invoices", "Income"].includes(page) && (
              <Button type="button" onClick={fromTrigger(() => setInvoice(emptyInvoice(today)))}>
                <Plus size={17} aria-hidden="true" /> New invoice
              </Button>
            )}
            {page === "Bookings" && (
              <div className="booking-entry-actions">
                <Button
                  ref={importTrigger}
                  secondary
                  onClick={() => setImportBooking(true)}
                >
                  <MessageCircle size={17} aria-hidden="true" /> Paste from WhatsApp
                </Button>
                <Button
                  disabled={!data.services.some((item) => item.active)}
                  onClick={fromTrigger(() => setNewBooking(true))}
                >
                  <Plus size={17} aria-hidden="true" /> Add booking
                </Button>
              </div>
            )}
            {page === "Services" && (
              <Button
                type="button"
                onClick={fromTrigger(() =>
                  setService({
                    name: "",
                    category: "Occasion",
                    description: "",
                    price: "",
                    duration: 90,
                    active: true,
                  })
                )}
              >
                <Plus size={17} aria-hidden="true" /> Add service
              </Button>
            )}
          </div>
          {error && (
            <div className="error error-banner" role="alert">
              {error}
              <button
                type="button"
                className="icon-button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {pendingReminder && (
            <section className="panel padded" aria-label="Studio reminder">
              <p role="status">A Studio reminder is ready. Finish or close your draft before opening it.</p>
              <Button type="button" secondary disabled={importBooking || settingsDirty} onClick={() => openReminder(pendingReminder)}>Open reminder</Button>
              <button type="button" className="text-button" onClick={() => setPendingReminder(null)}>Dismiss</button>
            </section>
          )}
          {!availableSections.some(([,name]) => name === page) && <p>This section requires the studio owner.</p>}
          {data.tools && page === "Clients" && <ClientBook key={focusClient} focusClient={focusClient} data={data} load={load} action={action} openBooking={openBooking} />}
          {data.tools && page === "Brands" && <BrandBook data={data} action={action} openInvoice={openInvoice} />}
          {data.tools && page === "Messages" && <Messages data={data} action={action} />}
          {data.tools && page === "Kit" && <Kit data={data} action={action} expense={setExpense} />}
          {data.tools && page === "Portfolio" && <React.Suspense fallback={<p role="status">Loading photos...</p>}>
            <StudioPortfolio data={data} action={action} load={load} refreshPublic={refreshPublic} />
          </React.Suspense>}
          {page === "Insights" && <Insights data={data} />}
          {page === "Today" && <Briefing data={data} commands={commands} alerts={alerts} />}
          {page === "Today" && (
            <StudioToday action={action} data={data} jobDate={jobDate} onDateChange={setJobDate} invoiceFromBooking={invoiceFromBooking} onViewInvoice={openInvoice} onOpenBooking={openBooking} />
          )}
          {page === "Calendar" && (
            <CalendarViews data={data} action={action} openBooking={openBooking}>
            <section className="panel">
              <StudioMonthCalendar data={data} action={action} renderBooking={(booking) => (
                <BookingList rows={[booking]} data={data} action={action} invoiceFromBooking={invoiceFromBooking} onOpenBooking={openBooking} />
              )} />
            </section>
            </CalendarViews>
          )}
          {page === "Overview" && (
            <Overview
              data={data}
              setPage={changePage}
              onOpenBooking={openBooking}
              action={action}
              invoiceFromBooking={invoiceFromBooking}
              onViewInvoice={openInvoice}
            />
          )}
          {page === "Bookings" && (importBooking ? (
            <React.Suspense fallback={<p role="status">Opening WhatsApp import...</p>}>
              <WhatsAppBooking
                data={data}
                action={action}
                commands={{...commands,
                  booking:id => { setImportBooking(false); openBooking(id); },
                  viewInvoice:id => { changePage("Invoices"); openInvoice(id); },
                  draft:values => setInvoice({...emptyInvoice(today),...values}),
                  bookingInvoice:b => setInvoice(bookingBill(b,today)),
                }}
                services={data.services}
                settings={s}
                today={today}
                onClose={closeImport}
                onSave={async (values, onError) => {
                  const saved = await action("/studio/bookings", values, "POST", "Pending booking saved", onError);
                  if (saved) {
                    setImportBooking(false);
                    setBookingId(saved.id);
                    return true;
                  }
                  return false;
                }}
              />
            </React.Suspense>
          ) : (
            <>
              <Bookings
                selected={selectedBooking}
                onShowAll={() => changePage("Bookings")}
                onOpenBooking={openBooking}
                data={data}
                action={action}
                invoiceFromBooking={invoiceFromBooking}
              />
              {!selectedBooking && Object.hasOwn(data, "calendarPath") && (
                <BookingCalendar path={data.calendarPath} action={action} />
              )}
            </>
          ))}
          {page === "Invoices" && (
            <Invoices
              data={data}
              onView={openInvoice}
              onNew={fromTrigger(() => setInvoice(emptyInvoice(today)))}
            />
          )}
          {page === "Income" && (
            <Income data={data} onView={openInvoice} action={action} />
          )}
          {page === "Services" && (
            data.services.length ? (
              <div className="admin-service-grid">
                {data.services.map((x) => (
                  <div className="panel admin-service" key={x.id}>
                    <div className="service-meta">
                      <span>{x.category}</span>
                      <Badge status={x.active ? "active" : "hidden"} />
                    </div>
                    <h2>{x.name}</h2>
                    <p>{x.description}</p>
                    <div>
                      <strong>{money(x.price, s.currency)}</strong>
                      <span>{durationLabel(x.duration)}</span>
                    </div>
                    <Button type="button" secondary onClick={fromTrigger(() => setService({ ...x }))}>
                      Edit service <ArrowUpRight size={16} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <section className="panel">
                <Empty
                  icon={Sparkles}
                  title="No services listed yet."
                  description="Add your first makeup package so clients can check availability and request bookings."
                  action={
                    <Button
                      type="button"
                      secondary
                      onClick={fromTrigger(() =>
                        setService({
                          name: "",
                          category: "Occasion",
                          description: "",
                          price: "",
                          duration: 90,
                          active: true,
                        }),
                      )}
                    >
                      <Plus size={16} aria-hidden="true" /> Add service
                    </Button>
                  }
                />
              </section>
            )
          )}
          {page === "Availability" && (
            <Availability
              data={data}
              action={action}
              onSettings={() => changePage("Settings")}
            />
          )}
          {page === "Settings" && (
            <>
              <Settings
                values={{ ...s, ...settingsDraft, currency: currencyLocked ? s.currency : settingsDraft.currency ?? s.currency }}
                currencyLocked={currencyLocked}
                dirty={settingsDirty}
                busy={settingsSaving}
                onChange={(key, value) => setSettingsDraft((current) => {
                  const next = { ...current };
                  const unchanged = key === "openDays"
                    ? value.length === s.openDays.length && value.every((day) => s.openDays.includes(day))
                    : value === s[key];
                  if (unchanged) delete next[key];
                  else next[key] = value;
                  return next;
                })}
                onSave={async () => {
                  const patch = { ...settingsDraft };
                  const lockedDraft = currencyLocked && Object.hasOwn(patch, "currency");
                  if (lockedDraft) delete patch.currency;
                  const showToast = toastAfterAction();
                  setSettingsSaving(true);
                  setError("");
                  try {
                    const saved = await api("/settings", patch, "PATCH");
                    await load();
                    setSettingsDraft({});
                    await refreshPublic();
                    showToast(lockedDraft || saved.currencyLocked
                      ? "Currency was not changed because the studio now has a booking or financial record."
                      : "Studio settings saved");
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setSettingsSaving(false);
                  }
                }}
              />
              {data.tools && <PreparationGuides data={data} action={action} />}
              <GoogleCalendarSync data={data} action={action} callback={googleCallback}
                clearCallback={() => setGoogleCallback(null)} />
              {data.googleSheets && (
                <GoogleSheetsCopy sheets={data.googleSheets} timezone={data.settings.timezone} action={action} />
              )}
            </>
          )}
          {page === "App & reminders" && <React.Suspense fallback={<p role="status">Loading reminders...</p>}>
            <StudioAppSettings />
          </React.Suspense>}
          </div>
          <footer className="workspace-footer">
            <span>{s.businessName} · Private Studio</span>
            <span>{dateLabel(today, { year: "numeric" })} · {timezoneLabel(s.timezone)} · {s.currency}</span>
          </footer>
        </div>
      </main>
      {overlay === "options" ? <PlannerOptions data={data} action={action} onClose={() => show("")} /> :
        overlay && <StudioSearch mode={overlay} data={data} commands={commands} alerts={alerts}
          page={page} sections={availableSections} close={() => show("")} />}
      {expense && <ExpenseForm initial={expense} today={today} currency={s.currency} onClose={() => setExpense(null)}
        onSave={async values => {
          await api("/expenses", values);
          setExpense(null);
          await load();
          toastAfterAction()("Expense recorded");
        }} />}
      <nav className="studio-tab-bar" aria-label="Studio sections">
        {primarySections.map((title) => {
          const [Icon] = sections.find(([, name]) => name === title);
          return (
            <button type="button" key={title} onClick={() => changePage(title, true)}
              aria-current={page === title ? "page" : undefined}>
              <Icon size={20} aria-hidden="true" />
              <span>{title}</span>
              {title === "Bookings" && bookingAlerts && <small aria-label={bookingAlerts}>{pending + changeCount}</small>}
            </button>
          );
        })}
        <button type="button" aria-haspopup="dialog" aria-expanded={showMore}
          aria-current={!primarySections.includes(page) ? "page" : undefined}
          onClick={fromTrigger(() => setShowMore(true))}>
          <Ellipsis size={20} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      {showMore && (
        <MobileNav label="More Studio sections" header="More" side="end"
          isOpen={showMore} onOpenChange={setShowMore}>
          <section className="studio-more-links">
            <StudioLinks mobile page={page} links={availableSections}
              select={title => { setShowMore(false); changePage(title); }} />
            <footer>
              <a href="/" target="_blank" rel="noreferrer"><ExternalLink size={18} /> Client booking page</a>
              <button onClick={() => { setShowMore(false); logout(); }}><LogOut size={18} /> Sign out</button>
            </footer>
          </section>
        </MobileNav>
      )}
      {toast && (
        <div className="toast" role="status" data-animate={toast.animate ? "" : undefined}>
          <CheckCircle2 size={18} aria-hidden="true" />
          {toast.message}
        </div>
      )}
      {newBooking && (
        <BookingModal
          ownerMode
          initialDate={page === "Today" && jobDate > today ? jobDate : today}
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
          data={data}
          currency={s.currency}
          onClose={() => setInvoice(null)}
          onSave={async (values) => {
            const showToast = toastAfterAction();
            if (invoice.id) {
              await api("/invoices/" + invoice.id, values, "PATCH");
              setInvoice(null);
              await load();
              showToast("Invoice updated");
              return;
            }
            const d = await api("/invoices", values);
            setInvoice(null);
            await load();
            changePage("Invoices");
            invoiceOpener.current = null;
            setViewInvoice({ id: d.id });
            showToast(d.confirmError || (d.confirmed ? "Invoice created. Booking confirmed." : "Invoice created"));
          }}
        />
      )}
      {editBooking && <BookingEditor booking={editBooking} data={data} action={action} onClose={() => setEditBooking(null)} />}
      {service && (
        <ServiceForm
          initial={service}
          currency={s.currency}
          onClose={() => setService(null)}
          onSave={async (values) => {
            const showToast = toastAfterAction();
            await api("/services/" + (service.id || "new"), values, "PUT");
            setService(null);
            await load();
            await refreshPublic();
            showToast("Service saved");
          }}
        />
      )}
    </div>
  );
}

function StudioLogin({ auth, onLogin, navigate, name, dark }) {
  const tester = new URLSearchParams(location.search).get("tester") === "1";
  const signingIn = tester || auth.configured;
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState(""),
    [setupKey, setSetupKey] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.focus();
  }, [signingIn]);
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
    <main className="login-page">
      <div className="login-topbar">
        <a href="/" className="text-button login-back" onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate(event.currentTarget.href);
        }}>
          <ArrowLeft size={17} aria-hidden="true" /> Back to booking page
        </a>
      </div>
      <div className="login-sheet">
        <div className="login-brand">
          <Logo name={name} tone={dark ? "light" : "dark"} />
          <span className="lock-circle" aria-hidden="true">
            <LockKeyhole size={18} strokeWidth={1.5} />
          </span>
        </div>
        <div className="login-form">
          <h1 ref={heading} tabIndex={-1}>
            {tester
              ? "Temporary tester access."
              : auth.configured
                ? <>Welcome <em>back.</em></>
                : "Make the studio yours."}
          </h1>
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
                autoCapitalize="none"
                enterKeyHint="next"
                value={setupKey}
                onChange={(e) => setSetupKey(e.target.value)}
                required
              />
            )}
            <section className={signingIn ? "login-password" : undefined}>
              <Field
                id="studio-password"
                label={signingIn ? "Studio password" : "Create a studio password"}
                type={signingIn && showPassword ? "text" : "password"}
                autoComplete={signingIn ? "current-password" : "new-password"}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint={signingIn ? "go" : "next"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={200}
                required
              />
              {signingIn && (
                <button type="button" aria-controls="studio-password"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? "Hide" : "Show"}
                </button>
              )}
            </section>
            {!signingIn && (
              <Field
                label="Confirm your password"
                type="password"
                autoComplete="new-password"
                enterKeyHint="go"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
              />
            )}
            <div role="alert">
              {error && <p className="error">{error}</p>}
            </div>
            <Button type="submit" className="full" disabled={busy}>
              {busy
                ? "Opening your studio…"
                : signingIn
                  ? "Open my studio"
                  : "Create my private workspace"}
              <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </form>
          <p className="small-copy muted login-footnote">
            {tester
              ? "Temporary access expires automatically and can be revoked by the app manager."
              : auth.configured
                ? "Keep your password safe. Contact the app manager if you need an access reset."
                : "Use at least 8 characters. Save this password somewhere safe."}
          </p>
        </div>
      </div>
    </main>
  );
}

function Stats({ data }) {
  const { invoices, bookings, payments, settings: s, today } = data;
  const unpaid = invoices.filter((i) => !i.cancelled_at && i.booking_status !== "cancelled" && i.paid < i.amount);
  const current = payments.filter((i) => i.date.startsWith(today.slice(0, 7)));
  const changeCount = bookings.filter((b) => b.changeRequest).length;
  const pendingCount = bookings.filter((b) => b.status === "pending").length;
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
            unpaid.reduce((n, i) => n + i.amount - i.paid, 0),
            s.currency,
          ),
          `${plural(unpaid.length, "unpaid or part-paid invoice")}; excludes uninvoiced bookings`,
        ],
        [
          CalendarDays,
          "Confirmed appointments",
          bookings.filter(
            (b) =>
              (b.date > today || (b.date === today && b.time >= data.now)) &&
              b.status === "confirmed",
          ).length,
          `Upcoming in ${timezoneLabel(s.timezone)}`,
        ],
        [
          Users,
          "Awaiting your confirmation",
          pendingCount,
          changeCount
            ? `${plural(changeCount, "change request")} also pending review`
            : "New requests from your booking page",
        ],
      ].map(([Icon, label, value, detail]) => (
        <div className={typeof value === "string" ? "stat-card stat-card-money" : "stat-card"} key={label}>
          <div>
            <span>{label}</span>
            <Icon size={18} strokeWidth={1.4} aria-hidden="true" />
          </div>
          <strong>{value}</strong>
          <small>{detail}</small>
        </div>
      ))}
    </div>
  );
}
function DecisionQueue({ data, setPage, onOpenBooking }) {
  const zone = timezoneLabel(data.settings.timezone);
  const changeRequests = data.bookings.filter((b) => b.changeRequest);
  const pendingRequests = data.bookings.filter((b) => b.status === "pending" && !b.changeRequest);
  const items = [
    ...changeRequests.slice(0, 3).map((b) => ({
      id: `change-${b.id}`,
      name: b.name,
      meta: `${dateLabel(b.date)} · ${b.time} ${zone} · ${b.changeRequest.kind === "cancel" ? "Cancellation requested" : "Reschedule requested"}`,
      status: "pending",
      badgeText: b.changeRequest.kind === "cancel" ? "Cancel request" : "Reschedule",
      cta: "Review",
      bookingId: b.id,
    })),
    ...pendingRequests.slice(0, 3).map((b) => {
      const inv = data.invoices.find((i) => i.booking_id === b.id);
      const paid = inv?.paid || b.deletedInvoice?.paid || 0;
      return {
        id: `pending-${b.id}`,
        name: b.name,
        meta: `${dateLabel(b.date)} · ${b.time} ${zone} · ${b.service_name} · ${paid > 0 ? `Paid ${money(paid, data.settings.currency)}` : "No payment recorded"}`,
        status: "pending",
        badgeText: "Awaiting confirmation",
        cta: "Review",
        bookingId: b.id,
      };
    }),
  ];
  const hasDecisions = items.length > 0;
  return (
    <section className="panel decision-queue" aria-labelledby="decision-queue-title">
      <div className="panel-heading">
        <div>
          <h2 id="decision-queue-title">Needs your decision</h2>
          <p className="reminder-date">
            {plural(changeRequests.length + pendingRequests.length, "booking action")}
          </p>
        </div>
        <button type="button" className="text-button" onClick={() => setPage("Bookings")}>
          Open bookings <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
      {hasDecisions ? (
        <ul className="decision-list" role="list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <span className="small-copy muted">{item.meta}</span>
              </div>
              <button type="button" className="button secondary small" onClick={() => onOpenBooking(item.bookingId)}>
                {item.cta}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="reminder-queue-note">All caught up. No pending requests or schedule changes.</p>
      )}
    </section>
  );
}
function tomorrowReminders(data) {
  return tomorrowJobs(data.bookings, addDays(data.today, 1));
}

function paymentReminderLink(phone, amount, currency, bankDetails, isDeposit, invoice) {
  if (invoice.collaboration)
    return `https://wa.me/${whatsapp(phone)}?text=${encodeURIComponent(invoiceWhatsAppText(invoice, { currency }, true))}`;
  const text = paymentReminderText(money(amount, currency, "id-ID"), bankDetails, isDeposit);
  return `https://wa.me/${whatsapp(phone)}?text=${encodeURIComponent(text)}`;
}

function AgendaWeek({ today, day, scheduled, onDateChange }) {
  return <fieldset className="agenda-week" aria-label="Jobs in the next seven days">
    {Array.from({ length: 7 }, (_, offset) => {
      const date = addDays(today, offset);
      return <button key={date} type="button" aria-pressed={date === day}
        aria-current={date === today ? "date" : undefined}
        aria-label={`${dateLabel(date, { weekday: "long", year: "numeric" })}, ${plural(scheduled.get(date)?.length ?? 0, "job")}`}
        onClick={() => onDateChange(date === today ? null : date)}>
        {dateLabel(date, { weekday: "short", day: undefined, month: undefined })}
        <time dateTime={date} data-busy={scheduled.has(date) || undefined}>{Number(date.slice(-2))}</time>
      </button>;
    })}
  </fieldset>;
}

function StudioToday({ action, data, jobDate, onDateChange, invoiceFromBooking, onViewInvoice, onOpenBooking }) {
  const { bookings, invoices, settings, today } = data;
  const [quickId, setQuickId] = useState(null);
  const quickBooking = bookings.find((b) => b.id === quickId && b.status !== "cancelled");
  const quickInvoice = quickBooking && invoices.find((i) => i.booking_id === quickBooking.id);
  const datedAgenda = jobDate && jobDate !== today;
  const day = datedAgenda ? jobDate : today;
  const lastDay = addDays(today, 6);
  const scheduled = new Map();
  function addJob(date, job) {
    if (!date || (date !== day && (date < today || date > lastDay))) return;
    if (!scheduled.has(date)) scheduled.set(date, []);
    scheduled.get(date).push(job);
  }
  const jobs = [];
  for (const booking of bookings) {
    if (booking.status === "cancelled") continue;
    addJob(booking.date, booking);
    if (booking.date === today) jobs.push(booking);
  }
  const jobIds = new Set(jobs.map((booking) => booking.id));
  const schedules = [
    ...invoices.filter((i) => i.collaboration).map((i) => ({ ...i, brand: i.collaboration.brand })),
    ...(data.retainedCollaborationSchedule || []).map((i) => ({ ...i, deleted: true })),
  ];
  for (const invoice of schedules) {
    if (invoice.shoot) addJob(invoice.shoot.date, { invoice, time: invoice.shoot.start });
    addJob(invoice.posting_date, { invoice, time: "Post" });
  }
  const agenda = (scheduled.get(day) ?? []).sort((a, b) => a.time.localeCompare(b.time));
  const bookingsById = new Map(bookings.map((booking) => [booking.id, booking]));
  const invoicedBookings = new Set(invoices.map((invoice) => invoice.booking_id));
  const payments = invoices.filter((invoice) =>
    !invoice.cancelled_at && invoice.booking_status !== "cancelled" && invoice.paid < invoice.amount &&
    (invoice.proof_pending || jobIds.has(invoice.booking_id) || invoice.due <= today),
  ).map((invoice) => {
    const booking = bookingsById.get(invoice.booking_id);
    const { deposit: unpaidDeposit, now: amount } = invoicePayment({
      ...invoice, appointment_date: booking?.date ?? invoice.appointment_date,
      booking_status: booking?.status ?? invoice.booking_status,
    }, today);
    const phone = validWhatsApp(invoice.phone) ? invoice.phone : booking?.phone;
    return {
      id: invoice.id,
      name: invoice.client,
      amount,
      label: invoice.proof_pending ? "Review transfer" : unpaidDeposit ? "Deposit due" : "Balance due",
      action: "View invoice",
      open: () => onViewInvoice(invoice.id),
      reminder: !invoice.proof_pending && settings.currency === "IDR" && validWhatsApp(phone) ? paymentReminderLink(phone, amount, settings.currency, invoice.bank_details, unpaidDeposit, invoice) : null,
    };
  });
  for (const job of jobs) {
    if (job.price > 0 && !job.deletedInvoice && !invoicedBookings.has(job.id)) payments.push({
      id: job.id,
      name: job.name,
      label: "No invoice",
      action: job.status === "pending" ? "Review booking" : "Edit booking",
      open: () => job.status === "pending" ? onOpenBooking(job.id) : invoiceFromBooking(job),
    });
  }
  const reminders = tomorrowReminders(data);

  return (
    <>
      {quickBooking && <BookingSheet key={quickId} booking={quickBooking} invoice={quickInvoice}
        settings={settings} action={action} onClose={() => setQuickId(null)}
        onOpen={() => onOpenBooking(quickId)}
        onEdit={() => { setQuickId(null); invoiceFromBooking(quickBooking); }} />}
      <nav className="today-jumps" aria-label="On this page">
        <a href="#today-jobs">Jobs <span>{agenda.length}</span></a>
        <a href="#today-payments">Payments <span>{payments.length}</span></a>
        <a href="#today-reminders">Reminders <span>{reminders.length}</span></a>
      </nav>
      <div className="today-layout">
        <section className="today-section" aria-labelledby="today-jobs">
          <h2 id="today-jobs" tabIndex={-1} aria-live="polite"><CalendarDays size={22} />{datedAgenda ? "Jobs for " + dateLabel(jobDate, { weekday: "long", year: "numeric" }) : "Today’s jobs"}</h2>
          <AgendaWeek today={today} day={day} scheduled={scheduled} onDateChange={onDateChange} />
          {datedAgenda && <button className="text-button" type="button" onClick={() => onDateChange(null)}>Back to today’s jobs</button>}
          {agenda.length ? (
            <ol className="today-agenda" role="list">
              {agenda.map((job) => {
                if (job.invoice) {
                  const i = job.invoice;
                  return <li key={i.id + job.time} className="today-job">
                    <span className="today-job-time">{job.time}</span>
                    <div className="today-job-detail">
                      <h3>{i.brand}</h3>
                      <p>{job.time === "Post" ? "Posting deadline" : "Shoot until " + i.shoot.end}</p>
                    </div>
                    {!i.deleted && <button type="button" className="today-action" onClick={() => onViewInvoice(i.id)}>View invoice</button>}
                  </li>;
                }
                const mapLink = job.maps_url || (job.address
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`
                  : null);
                return (
                  <li key={job.id} className="today-job today-appointment">
                    <p className="today-job-time">
                      {job.ready_by ? "Ready by " : "Start "}
                      <time dateTime={`${job.date}T${job.ready_by || job.time}`}>{job.ready_by || job.time}</time>
                      {job.ready_by && <small>Start {job.time}</small>}
                    </p>
                    <div className="today-job-detail">
                      <div className="today-job-heading">
                        <h3>{job.name}</h3>
                        <span className="today-status" data-status={job.status}>{job.status === "pending" ? "Pending request" : job.status}</span>
                      </div>
                      <p>{job.service_name}{job.party_size > 1 && ` · ${job.party_size} people`}</p>
                      <div className="today-location">
                        <p>{job.address || (mapLink ? "Location shared as a Maps link" : "No address provided")}</p>
                        {job.patokan && <p>Patokan: {job.patokan}</p>}
                      </div>
                    </div>
                    <div className="today-job-actions">
                      <button type="button" className="today-action today-quick" aria-haspopup="dialog"
                        aria-label={`Payments for ${job.name}`} onClick={fromTrigger(() => setQuickId(job.id))}>
                        <ReceiptText size={16} aria-hidden="true" /> Payment
                      </button>
                      <button type="button" className="today-action" onClick={() => onOpenBooking(job.id)} aria-label={`Open booking for ${job.name}`}>
                        Open booking
                      </button>
                      {validWhatsApp(job.phone) && (
                        <a className="today-action" href={bookingContactLink(job, settings.timezone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${job.name} about booking`}>
                          <MessageCircle size={16} aria-hidden="true" /> WhatsApp
                        </a>
                      )}
                      {mapLink && (
                        <a className="today-action" href={mapLink} target="_blank" rel="noreferrer" aria-label={`Open Maps for ${job.name}`}>
                          <MapPin size={16} aria-hidden="true" /> Open Maps
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : <p className="today-empty">{datedAgenda ? "No jobs scheduled for this date." : "No jobs scheduled for today."}</p>}
        </section>
        <div className="today-followups">
          <section className="today-section" aria-labelledby="today-payments">
            <h2 id="today-payments" tabIndex={-1}><ReceiptText size={22} />Payments to follow up</h2>
            {payments.length ? (
              <ul className="today-list today-payments-list" role="list">
                {payments.map((payment) => (
                  <li key={payment.id}>
                    <div>
                      <h3>{payment.name}</h3>
                      <p>{payment.label}{payment.amount != null && <> · <strong>{money(payment.amount, settings.currency)} outstanding</strong></>}</p>
                    </div>
                    <div className="today-payment-actions">
                      <button type="button" className="today-action" onClick={fromTrigger(payment.open)} aria-label={`${payment.action} for ${payment.name}`}>
                        <ReceiptText size={16} aria-hidden="true" /> {payment.action}
                      </button>
                      {payment.reminder && (
                        <a className="today-action" href={payment.reminder} target="_blank" rel="noreferrer" aria-label={`WhatsApp draft for ${payment.name}`}>
                          <MessageCircle size={16} aria-hidden="true" /> WhatsApp draft
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="today-empty">No outstanding payments to follow up today.</p>}
          </section>
          <section className="today-section" aria-labelledby="today-reminders">
            <h2 id="today-reminders" tabIndex={-1}><BellRing size={22} />Reminders to send</h2>
            {reminders.length ? (
              <>
                <p className="today-section-note">Tomorrow’s appointments · Opens a WhatsApp draft</p>
                <ul className="today-list" role="list">
                  {reminders.map((booking) => (
                    <li key={booking.id}>
                      <div>
                        <h3>{booking.name}</h3>
                        <p>{booking.time} · {booking.service_name}</p>
                        {!validWhatsApp(booking.phone) && <p>No valid WhatsApp number</p>}
                      </div>
                      {validWhatsApp(booking.phone) && (
                        <a className="today-action" href={reminderLink(booking, settings, true)} target="_blank" rel="noreferrer" aria-label={`WhatsApp reminder for ${booking.name}`}>
                          <MessageCircle size={16} aria-hidden="true" /> WhatsApp
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="today-empty">No confirmed appointments tomorrow.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function ReminderQueue({ data }) {
  const tomorrow = addDays(data.today, 1);
  const bookings = tomorrowReminders(data);
  const zone = timezoneLabel(data.settings.timezone);
  return (
    <section className="panel reminder-queue" aria-labelledby="reminder-queue-title">
      <div className="panel-heading">
        <div>
          <h2 id="reminder-queue-title">Tomorrow’s WhatsApp reminders</h2>
          <p className="reminder-date">
            {dateLabel(tomorrow, { weekday: "long" })} · {zone}
          </p>
        </div>
      </div>
      {bookings.length ? (
        <>
          <p className="reminder-queue-note">Open a draft, then send it in WhatsApp.</p>
          <ul className="reminder-list" role="list">
            {bookings.map((booking) => (
              <li key={booking.id}>
                <div>
                  <strong>{booking.name}</strong>
                  <span className="small-copy muted">
                    {booking.time} · {booking.service_name}
                  </span>
                </div>
                {validWhatsApp(booking.phone) ? (
                  <a
                    className="button secondary small"
                    href={reminderLink(booking, data.settings, true)}
                    aria-label={`WhatsApp reminder for ${booking.name}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle size={16} aria-hidden="true" /> WhatsApp
                  </a>
                ) : (
                  <span className="small-copy muted">No valid WhatsApp number</span>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="reminder-queue-note">No confirmed appointments tomorrow.</p>
      )}
    </section>
  );
}
const alertGroups = [
  ["overdue", "Overdue", "Past the due date and still unpaid."],
  ["full", "Full payment due", "Full payment selected or required by H-7."],
  ["due", "Balance due", "These balances are due within the next seven days."],
  ["deposit", "Deposit due", "Amount needed to reach the 50% deposit."],
];
function alertMeta(item, zone) {
  const when = item.date ? `${dateLabel(item.date, { weekday: "short" })}${item.time ? ` · ${item.time} ${zone}` : ""}` : "No appointment linked";
  const timing = {
    overdue: `Due ${dateLabel(item.due)} · ${plural(item.days, "day")} late`,
    due: item.days === 0 ? "Due today" : `Due ${dateLabel(item.due)} · in ${plural(item.days, "day")}`,
    deposit: !item.booking ? `Due ${dateLabel(item.due)}` : item.status === "pending" ? "Pending request" : "Confirmed",
  }[item.kind];
  return `${when} · ${timing}`;
}
function MoneyAlerts({ data, onViewInvoice, invoiceFromBooking, limit = 4 }) {
  const { overdue, due, deposit } = moneyAlerts(data);
  const groups = {
    overdue, due,
    full: deposit.filter(item => item.deposit === item.total),
    deposit: deposit.filter(item => item.deposit < item.total),
  };
  const zone = timezoneLabel(data.settings.timezone);
  const currency = data.settings.currency;
  const all = alertGroups.flatMap(([key]) => groups[key]);
  const owed = all.reduce((n, item) => n + (item.kind === "deposit" ? item.deposit - item.paid : item.balance), 0);
  return (
    <section className="panel money-alerts" aria-labelledby="money-alerts-title">
      <div className="panel-heading">
        <div>
          <h2 id="money-alerts-title" tabIndex={-1}>Money alerts</h2>
          <p className="reminder-date">
            {all.length
              ? `${money(owed, currency)} to collect · ${plural(all.length, "payment")}`
              : "Deposits and balances are on time"}
          </p>
        </div>
      </div>
      {all.length ? (
        <div className="money-alert-groups">
          {alertGroups.filter(([key]) => groups[key].length).map(([key, label, hint]) => (
            <div className={"money-alert-group " + key} key={key}>
              <div className="money-alert-group-head">
                <h3>{label}</h3>
                <span className="small-copy muted">{hint}</span>
              </div>
              <ul className="decision-list money-alert-list" role="list">
                {groups[key].slice(0, limit).map((item) => {
                  const isDeposit = key === "deposit";
                  const amount = isDeposit ? item.deposit - item.paid : item.balance;
                  return (
                    <li key={item.kind + item.id}>
                      <div>
                        <strong>{item.name}</strong>
                        <span className="small-copy muted">{alertMeta(item, zone)}</span>
                      </div>
                      <span className="money-alert-amount">
                        {money(amount, currency)}
                        <small>{isDeposit ? "toward deposit" : item.paid ? "remaining" : "unpaid"}</small>
                      </span>
                      <div className="money-alert-actions">
                        {item.invoice && !item.invoice.proof_pending && validWhatsApp(item.phone) && (
                          <a className="button secondary small" href={paymentReminderLink(item.phone, amount, currency, item.invoice.bank_details?.trim() || data.settings.bankDetails, isDeposit, item.invoice)} target="_blank" rel="noreferrer" aria-label={`WhatsApp payment draft for ${item.name}`}>
                            <MessageCircle size={16} aria-hidden="true" /> Draft
                          </a>
                        )}
                        {item.invoice ? (
                          <button type="button" className="button secondary small" onClick={fromTrigger(() => onViewInvoice(item.invoice.id, true))}>
                            {item.invoice.proof_pending ? "Review transfer" : isDeposit ? "Record DP" : "Record payment"}
                          </button>
                        ) : (
                          <button type="button" className="button secondary small" onClick={fromTrigger(() => invoiceFromBooking(item.booking))}>
                            {item.status === "pending" ? "Create invoice" : "Edit booking"}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {groups[key].length > limit && (
                <p className="reminder-queue-note">{groups[key].length - limit} more in Invoices.</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="reminder-queue-note">No deposits missing, no balances due in the next seven days, and nothing overdue.</p>
      )}
    </section>
  );
}
function Overview({
  data,
  setPage,
  onOpenBooking,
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
  const todayConfirmed = upcoming.filter((b) => b.date === data.today).length;
  return (
    <>
      <div className="overview-action-grid">
        <DecisionQueue data={data} setPage={setPage} onOpenBooking={onOpenBooking} />
        <ReminderQueue data={data} />
      </div>
      <MoneyAlerts data={data} onViewInvoice={onViewInvoice} invoiceFromBooking={invoiceFromBooking} />
      <Stats data={data} />
      <section className="panel overview-appointments">
        <div className="panel-heading">
          <div>
            <h2>Your next appointments</h2>
            <p className="reminder-date">
              {todayConfirmed
                ? `${plural(todayConfirmed, "confirmed appointment")} today · ${timezoneLabel(data.settings.timezone)}`
                : `Today and upcoming confirmed in ${timezoneLabel(data.settings.timezone)}`}
            </p>
          </div>
          <button type="button" className="text-button" onClick={() => setPage("Bookings")}>
            View all <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
        <BookingList
          rows={upcoming}
          data={data}
          action={action}
          invoiceFromBooking={invoiceFromBooking}
          empty={
            <Empty
              title="No upcoming confirmed appointments"
              description="Review pending requests or add a booking from WhatsApp."
              action={
                <Button secondary onClick={() => setPage("Bookings")}>
                  View bookings <ArrowUpRight size={16} aria-hidden="true" />
                </Button>
              }
            />
          }
        />
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Recent invoices</h2>
          </div>
          <button type="button" className="text-button" onClick={() => setPage("Invoices")}>
            View invoices <ArrowRight size={16} aria-hidden="true" />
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
            title="No invoices yet"
            description="Create an invoice to record payments and track the balance."
          />
        )}
      </section>
    </>
  );
}
function BookingUtilityAction({ icon: Icon, href, next = false, children, ...props }) {
  const className = "small booking-utility-button" + (next ? " booking-next-step" : "");
  const content = (
    <>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>{children}</span>
    </>
  );
  const description = next ? "Suggested next step" : undefined;
  return href ? (
    <a className={"button secondary " + className} href={href} target="_blank" rel="noreferrer" aria-description={description}>
      {content}
    </a>
  ) : (
    <Button secondary type="button" className={className} aria-description={description} {...props}>
      {content}
    </Button>
  );
}
function BookingUtilityGroup({ label, children }) {
  return (
    <div className="booking-utility-controls" role="group" aria-label={label}>
      {children}
    </div>
  );
}
function BookingEditor({ booking, data, action, onClose }) {
  const bookedEnd = offsetBookingTime(booking.time, booking.duration);
  const initialReady = booking.ready_by || bookedEnd;
  const [location, setLocation] = useState({
      address: booking.address,
      patokan: booking.patokan,
      maps_url: booking.maps_url,
    }),
    [serviceId, setServiceId] = useState(String(booking.service_id)),
    [pax, setPax] = useState(String(booking.party_size)),
    [ready, setReady] = useState(initialReady),
    [startOverride, setStartOverride] = useState(null),
    [transport, setTransport] = useState(booking.transport_fee === null ? "" : String(booking.transport_fee)),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const linked = data.invoices.find((i) => i.booking_id === booking.id) || booking.deletedInvoice;
  const paid = linked && (linked.paid > 0 || (data.paymentHistory || data.payments).some((p) => p.invoice_id === linked.id));
  const timingLocked = !["pending", "confirmed", "completed"].includes(booking.status);
  const quoteLocked = paid || timingLocked || Boolean(linked?.breakdown || linked?.proof_pending);
  const people = Number(pax);
  const service = data.services.find((item) => String(item.id) === serviceId);
  const packageChanged = serviceId !== String(booking.service_id) || people !== booking.party_size;
  const suggestStart = packageChanged && booking.ready_by && booking.ready_by === bookedEnd;
  const time = startOverride ?? (suggestStart
    ? service && Number.isInteger(people) ? offsetBookingTime(ready, -service.duration * people) : ""
    : booking.time);
  const timingChanged = suggestStart || ready !== initialReady || time !== booking.time;
  const timeInOrder = Boolean(ready && time && time < ready);
  const invoicingCompleted = booking.status === "completed" && !linked;
  return (
        <Modal title="Edit booking" onClose={onClose}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (
                  await action(
                    "/studio/bookings/" + booking.id,
                    {
                      ...location,
                      ...(!quoteLocked && {
                        ...(booking.service_id !== null || serviceId !== "null" ? { service_id: Number(serviceId) } : {}),
                        party_size: people,
                      }),
                      ...(!timingLocked && timingChanged ? { time, ready_by: ready } : {}),
                      ...(!quoteLocked && (transport !== "" || booking.transport_fee !== null || invoicingCompleted)
                        ? { transport_fee: Number(transport) } : {}),
                    },
                    "PATCH",
                    "Booking saved",
                    setError,
                  )
                )
                  onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="form-grid">
              <Field label="Ready by" type="time" required value={ready}
                onChange={(e) => setReady(e.target.value)} disabled={timingLocked || busy} />
              <Field label="Start time" type="time" required value={time}
                onChange={(e) => setStartOverride(e.target.value)} disabled={timingLocked || busy} />
              <Field label="Service package">
                <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} disabled={quoteLocked || busy} required>
                  {booking.service_id === null && <option value="null">{booking.service_name}</option>}
                  {data.services.filter((s) => s.active || s.id === booking.service_id).map((s) =>
                    <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="People" type="number" min="1" max="8" step="1" required
                value={pax} onChange={(e) => setPax(e.target.value)} disabled={quoteLocked || busy} />
              <MoneyField label={`Transport fee (${data.settings.currency})`} currency={data.settings.currency}
                value={transport} onChange={(e) => setTransport(e.target.value)} disabled={quoteLocked || busy} />
            </div>
            {timingChanged && ready && time && !timeInOrder && <p className="error" role="alert">Start time must be before Ready by.</p>}
            {!timingLocked && <ScheduleCheck booking={booking} data={data} date={booking.date} start={time}
              end={timingChanged ? ready : offsetBookingTime(time, packageChanged && service ? service.duration * people : booking.duration)} />}
            {paid && <p className="field-hint">The package, pax and transport fee cannot be changed after a payment is recorded.</p>}
            {!quoteLocked && linked?.transport_fee === null && (
              <p className="field-hint">This invoice predates automatic pricing. Booking edits do not change its total. Any price correction must be made separately on the invoice.</p>
            )}
            <BookingLocationFields
              location={location}
              onChange={(field, value) =>
                setLocation({ ...location, [field]: value })
              }
            />
            {error && <p className="error" role="alert">{error}</p>}
            <Button type="submit" disabled={busy || (timingChanged && !timeInOrder)}>
              Save booking
            </Button>
          </form>
        </Modal>
  );
}
function reminderLink(b, s, tomorrow) {
  const text = appointmentReminderText({
    name: b.name, service: t(b.service_name, "id"),
    schedule: `${indonesianDateLabel(b.date)} pukul ${b.time} ${timezoneLabel(s.timezone)}`,
    address: b.address, mapsUrl: b.maps_url, ref: b.id, tomorrow,
  });
  return `https://wa.me/${whatsapp(b.phone)}?text=${encodeURIComponent(text)}`;
}
function bookingContactLink(b, timezone) {
  const isIndonesian = clientLanguage === "id";
  const text = bookingFollowUpText({
    client: b.name, service: clientText(b.service_name),
    schedule: `${isIndonesian ? indonesianDateLabel(b.date) + " pukul " : b.date + " "}${b.time} ${timezoneLabel(timezone)}`,
    ref: b.id, status: b.status,
  }, clientLanguage);
  return `https://wa.me/${whatsapp(b.phone)}?text=${encodeURIComponent(text)}`;
}
function BookingChangeReview({ booking, action, paid, data }) {
  const { settings } = data;
  const [busy, setBusy] = useState(false),
    [confirmCancel, setConfirmCancel] = useState(false),
    [error, setError] = useState("");
  const request = booking.changeRequest;
  const cancel = request.kind === "cancel";
  async function review(status) {
    setBusy(true);
    setError("");
    await action(
      `/bookings/${booking.id}/change-requests/${request.id}`,
      { status },
      "PATCH",
      status === "approved" ? "Change request approved" : "Change request declined",
      setError,
    );
    setBusy(false);
  }
  return (
    <div className="booking-change-review">
      <strong>{cancel ? "Cancellation requested" : "Reschedule requested"}</strong>
      {!cancel && (
        <ScheduleCheck data={data} booking={booking} date={request.proposed_date} start={request.proposed_time}
          end={offsetBookingTime(request.proposed_time, booking.duration)} />
      )}
      {request.note && <p>{cancel ? "Reason: " : "Note: "}{request.note}</p>}
      {error && !confirmCancel && <p role="alert">{error}</p>}
      <div className="booking-change-actions">
        <button type="button" className="text-button" disabled={busy}
          onClick={fromTrigger(() => cancel ? setConfirmCancel(true) : review("approved"))}>Approve</button>
        <button type="button" className="text-button" disabled={busy} onClick={() => review("declined")}>Decline</button>
      </div>
      {confirmCancel && <CancelBookingDialog booking={booking} settings={settings} paid={paid}
        busy={busy} error={error} onClose={() => setConfirmCancel(false)} onConfirm={() => review("approved")} />}
    </div>
  );
}
function CancelBookingDialog({ booking, settings, paid, busy, error, onClose, onConfirm }) {
  return (
    <Modal title="Cancel booking" onClose={busy ? () => {} : onClose} pending={busy}>
      <div className="status-dialog-body">
        <p className="status-dialog-summary">{booking.name} · {dateLabel(booking.date)} at {booking.time} {timezoneLabel(settings.timezone)}</p>
        <p>This permanently cancels the booking and frees the time slot. It cannot be reopened; a new request will be needed.</p>
        <p>Existing invoices and payments remain unchanged. {paid > 0 && <>{money(paid, settings.currency)} has been paid. Any refund must be handled separately.</>}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="button-row">
          <Button secondary disabled={busy} onClick={onClose}>Keep booking</Button>
          <Button disabled={busy} onClick={onConfirm}>Cancel booking</Button>
        </div>
      </div>
    </Modal>
  );
}
function DeleteBookingDialog({ booking, settings, details, busy, error, onClose, onConfirm }) {
  const [confirmed, setConfirmed] = useState(false);
  const hasPayment = details.paid > 0 || details.income > 0;
  return (
    <Modal title="Delete booking" onClose={busy ? () => {} : onClose} pending={busy}>
      <div className="status-dialog-body">
        <p className="status-dialog-summary">{booking.name} · {dateLabel(booking.date)} at {booking.time} {timezoneLabel(settings.timezone)}</p>
        <p>This permanently deletes the booking{details.hasInvoice ? " and its invoice" : ""}. It cannot be undone.</p>
        {details.income > 0 ? (
          <p className="studio-warning-note">This also deletes the payment history and removes <strong>{money(details.income, settings.currency)}</strong> from income totals. It does not issue a refund.</p>
        ) : details.paid > 0 ? (
          <p className="studio-warning-note">The invoice is marked paid, but there is no active payment in the income ledger. Deleting does not issue a refund.</p>
        ) : details.paymentCount > 0 && (
          <p>This also deletes the voided payment history. Income totals will not change.</p>
        )}
        {hasPayment && (
          <label className="checkbox-field">
            <input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} />
            I confirm no payment was actually received.
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="button-row">
          <Button secondary disabled={busy} onClick={onClose}>Keep booking</Button>
          <Button disabled={busy || (hasPayment && !confirmed)} onClick={onConfirm}>
            {hasPayment ? "Delete booking and payments" : "Delete booking"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
function ReturningClient({ data, booking }) {
  const profile = linkedProfile(data,booking);
  if (!profile || !data.bookings.some(b => profile.bookings.includes(b.id) && earned(b) &&
    (b.date < booking.date || (b.date === booking.date && b.time < booking.time)))) return null;
  return <small>Returning client</small>;
}

function BookingList({ rows, data, action, invoiceFromBooking, onOpenBooking, empty, focused = false }) {
  const list = useRef(null);
  const [focusCandidates, setFocusCandidates] = useState(null);
  function focusAfterStatus(id) {
    const index = rows.findIndex((booking) => booking.id === id);
    setFocusCandidates([...rows.slice(index + 1), ...rows.slice(0, index).reverse(), rows[index]].map((booking) => booking.id));
  }
  useLayoutEffect(() => {
    if (!focusCandidates) return;
    const names = [...(list.current?.querySelectorAll("[data-booking-name]") || [])];
    const target = focusCandidates.map((id) => names.find((name) => name.dataset.bookingName === id)).find(Boolean);
    if (target) target.focus();
    else if (document.activeElement === document.body) {
      document.querySelector("main h1[tabindex]")?.focus();
    }
  }, [focusCandidates]);
  if (!rows.length) return empty;
  return (
    <div className="booking-list" ref={list}>
      {rows.map((booking) => (
        <BookingCard key={booking.id} booking={booking} data={data} action={action} focused={focused} onOpenBooking={onOpenBooking}
          invoiceFromBooking={invoiceFromBooking} onStatusSaved={focusAfterStatus} />
      ))}
    </div>
  );
}
function BookingCard({ booking: b, data, action, invoiceFromBooking, onStatusSaved, onOpenBooking, focused }) {
  const [editing, setEditing] = useState(false);
  const [confirmationTransport, setConfirmationTransport] = useState("0");
  const [exception, setException] = useState("");
  const [statusDialog, setStatusDialog] = useState(false);
  const [cancelDialog, setCancelDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [correction, setCorrection] = useState(null);
  const inFlight = useRef(false);
  const invoice = data.invoices.find((i) => i.booking_id === b.id),
    paid = invoice?.paid || b.deletedInvoice?.paid || 0,
    total = invoice?.amount ?? b.price + (b.transport_fee ?? 0);
  const deletedPayments = b.deletedInvoice
    ? (data.paymentHistory || data.payments).filter((p) => p.invoice_id === b.deletedInvoice.id)
    : [];
  const confirmed = b.status === "confirmed";
  const active = b.status === "pending" || confirmed;
  const canDelete = Object.hasOwn(data, "calendarPath");
  const primary = confirmed ? "Complete" : "Confirm";
  const Name = focused ? "h1" : "h3";
  const needsQuote = !invoice && b.transport_fee === null && !confirmed;
  const needsException = !invoice || paid < (invoice.due <= data.today ? total :
    paymentToConfirm(total,b.date,data.today,invoice.payment_mode));
  const statusControls = { disabled: busy, "aria-busy": busy || undefined };
  function openDelete() {
    const linked = invoice || b.deletedInvoice;
    const payments = linked ? (data.paymentHistory || data.payments).filter((p) => p.invoice_id === linked.id) : [];
    setStatusError("");
    setDeleteDialog({
      hasInvoice: Boolean(invoice),
      paid,
      paymentCount: payments.length,
      income: payments.filter((p) => !p.voided_at).reduce((total, p) => total + p.amount, 0),
    });
  }
  async function deleteBooking() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatusError("");
    try {
      if (await action("/bookings/" + b.id, {
        expectedPaid: deleteDialog.paid,
        expectedPaymentCount: deleteDialog.paymentCount,
      }, "DELETE", "Booking deleted", setStatusError)) {
        setDeleteDialog(null);
        onStatusSaved(b.id);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function updateStatus(status) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatusError("");
    let saved;
    try {
      const body = status === "confirmed"
        ? { status, date: b.date, time: b.time, ...(needsException && { exception }),
          ...(needsQuote ? { transport_fee: Number(confirmationTransport) } : {}) }
        : { status };
      saved = await action("/bookings/" + b.id, body, "PATCH", `Appointment ${status}`, setStatusError);
    } finally {
      inFlight.current = false;
      setBusy(false);
      setStatusDialog(false);
    }
    if (saved) {
      setCancelDialog(false);
      onStatusSaved(b.id);
    }
  }
  const tomorrow = b.date === addDays(data.today, 1);
  const reminderNext = confirmed && tomorrow && validWhatsApp(b.phone);
  const paymentNext = !reminderNext && active && paid < total;
  const depositDue = invoice && invoicePayment(invoice, data.today).deposit;
  const canMessageInvoice = invoice && b.status !== "cancelled" && validWhatsApp(invoice.phone);
  const reminder = confirmed && (
    <BookingUtilityGroup label="Client">
      <BookingUtilityAction icon={BellRing} href={reminderLink(b, data.settings, tomorrow)} next={reminderNext}>
        WhatsApp reminder{tomorrow ? " · Tomorrow" : ""}
      </BookingUtilityAction>
    </BookingUtilityGroup>
  );
  return (
    <article className="booking-row">
      <div className="booking-date">
        <strong>{new Date(b.date + "T12:00").getDate()}</strong>
        <span>
          {dateLabel(b.date, { month: "short", day: undefined })}
        </span>
      </div>
      <div className="booking-info">
        <div className="booking-identity">
          <Name tabIndex={-1} data-booking-name={b.id}>{b.name}</Name>
          <ReturningClient data={data} booking={b} />
          <Badge status={b.status} />
        </div>
        <span>
          {b.service_name} · {b.time} {timezoneLabel(data.settings.timezone)}
          {" · "}{durationLabel(b.duration)}
        </span>
        {b.changeRequest && (
          <BookingChangeReview key={b.changeRequest.id} booking={b} action={action} paid={paid} data={data} />
        )}
        {focused && active && !invoice && !b.deletedInvoice && b.status === "pending" &&
          <Button secondary onClick={fromTrigger(() => invoiceFromBooking(b))}>Create invoice</Button>}
        {focused && invoice && (
          <div className="booking-invoice-actions">
            <Button secondary onClick={fromTrigger(() => invoiceFromBooking(b))}>View invoice</Button>
            {active && paid < total && (
              <Button onClick={fromTrigger(() => invoiceFromBooking(b, true))}>
                {invoice.proof_pending ? "Review transfer" : depositDue ? "Record DP" : "Record payment"}
              </Button>
            )}
          </div>
        )}
        <div className="booking-card-contact">
          <a
            className="text-button"
            href={bookingContactLink(b, data.settings.timezone)}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={16} strokeWidth={1.75} aria-hidden="true" /> {b.phone}
          </a>
          {b.email && (
            <a className="text-button" href={`mailto:${encodeURIComponent(b.email).replace("%40", "@")}`}>
              <Mail size={16} strokeWidth={1.75} aria-hidden="true" /> {b.email}
            </a>
          )}
        </div>
        {b.notes && <p className="booking-note">{b.notes}</p>}
        {b.address && (
          <p>
            <MapPin size={16} strokeWidth={1.75} aria-hidden="true" /> {b.address}
          </p>
        )}
        {b.patokan && <p><strong>Patokan:</strong> {b.patokan}</p>}
        {b.maps_url && (
          <p>
            <a className="text-button booking-maps" href={b.maps_url} target="_blank" rel="noreferrer">
              <MapPin size={16} strokeWidth={1.75} aria-hidden="true" /> Open in Google Maps
            </a>
          </p>
        )}
        {focused && <InvoicePaymentHistory currency={data.settings.currency} payments={deletedPayments}
          onVoid={(p, opener) => {
            opener.focus({ preventScroll: true });
            setCorrection(p);
          }} />}
      </div>
      <div className="booking-actions">
        <div className="booking-payment">
          <span className="booking-total">
            Total <strong>{money(total, data.settings.currency)}</strong>
          </span>
          {paid ? (
            <>
              <span>Paid <strong>{money(paid, data.settings.currency)}</strong></span>
              <span>Balance <strong>{money(total - paid, data.settings.currency)}</strong></span>
            </>
          ) : <span>No payment recorded</span>}
        </div>
        <div className="booking-action-groups" role="group" aria-label="Booking actions">
          {active && (
            <Button type="button" className="small" {...statusControls} onClick={fromTrigger(() => {
              setConfirmationTransport("0");
              setException("");
              setStatusDialog(true);
            })}>
              <Check size={16} strokeWidth={1.75} aria-hidden="true" /> {primary}
            </Button>
          )}
          {reminderNext && reminder}
          {!focused && onOpenBooking && deletedPayments.length > 0 && <BookingUtilityGroup label="Payment">
            <BookingUtilityAction icon={ReceiptText} onClick={() => onOpenBooking(b.id)}>View payment history</BookingUtilityAction>
          </BookingUtilityGroup>}
          {invoice && (!focused || canMessageInvoice) && (
            <BookingUtilityGroup label="Payment">
              {!focused && <BookingUtilityAction
                icon={ReceiptText}
                next={paymentNext}
                onClick={fromTrigger(() => invoiceFromBooking(b))}
              >
                View invoice
              </BookingUtilityAction>}
              {canMessageInvoice && (
                <BookingUtilityAction
                  icon={MessageCircle}
                  aria-label={`Send invoice on WhatsApp to ${b.name}`}
                  onClick={fromTrigger(() => openInvoiceWhatsApp(invoice, data.settings, action, setStatusError))}
                >
                  Send invoice on WhatsApp
                </BookingUtilityAction>
              )}
            </BookingUtilityGroup>
          )}
          {!reminderNext && reminder}
          <BookingUtilityGroup label="Schedule">
            <BookingUtilityAction icon={Pencil} onClick={fromTrigger(() => setEditing(true))}>Edit booking</BookingUtilityAction>
            {confirmed && (
              <BookingUtilityAction icon={CalendarDays} href={calendarLink(b, data.settings)}>
                Add to Google Calendar
              </BookingUtilityAction>
            )}
          </BookingUtilityGroup>
          {(active || canDelete) && (
            <div className="booking-cancel booking-utility-controls">
              {canDelete && (
                <BookingUtilityAction icon={Trash2} {...statusControls} onClick={fromTrigger(openDelete)}>
                  Delete
                </BookingUtilityAction>
              )}
              {active && <BookingUtilityAction icon={X} {...statusControls} onClick={fromTrigger(() => {
                setStatusError("");
                setCancelDialog(true);
              })}>Cancel</BookingUtilityAction>}
            </div>
          )}
        </div>
        {statusError && !cancelDialog && !deleteDialog && <p className="error booking-action-error" role="alert">{statusError}</p>}
        <small className="booking-reference">{b.id}</small>
      </div>
      {editing && <BookingEditor booking={b} action={action} data={data} onClose={() => setEditing(false)} />}
      {correction && <CorrectPaymentDialog payment={correction} currency={data.settings.currency} action={action} deletedInvoice
        cancelled={b.status === "cancelled" || Boolean(b.deletedInvoice.cancelled_at)}
        onClose={() => setCorrection(null)} onSaved={() => setCorrection(null)} />}
      {active && cancelDialog && <CancelBookingDialog booking={b} settings={data.settings} paid={paid}
        busy={busy} error={statusError} onClose={() => setCancelDialog(false)} onConfirm={() => updateStatus("cancelled")} />}
      {deleteDialog && <DeleteBookingDialog booking={b} settings={data.settings} details={deleteDialog}
        busy={busy} error={statusError} onClose={() => { setDeleteDialog(null); setStatusError(""); }} onConfirm={deleteBooking} />}
      {active && statusDialog && (
        <Modal title={primary + " appointment"} onClose={() => setStatusDialog(false)}>
          <form className="status-dialog-body" onSubmit={(e) => {
            e.preventDefault();
            updateStatus(confirmed ? "completed" : "confirmed");
          }}>
            <p className="status-dialog-summary">
              {b.name} · {dateLabel(b.date)} at {b.time} {timezoneLabel(data.settings.timezone)}
            </p>
            {confirmed ? (
              <p>This marks the appointment complete and cannot be undone.</p>
            ) : (
              <p className={paid === 0 ? "studio-warning-note" : undefined}>
                {paid === 0 && "No deposit or payment is recorded. "}
                {bookingMessage("bookingConfirmation")}
              </p>
            )}
            {needsQuote && <MoneyField label={`Transport fee (${data.settings.currency})`} currency={data.settings.currency}
              value={confirmationTransport} onChange={(e) => setConfirmationTransport(e.target.value)} required />}
            {!confirmed && (invoice?.proof_pending ? <p>Review the transfer in Invoices before confirming.</p> :
              needsException && (canDelete ? <Field label="Payment exception reason" required maxLength={300}
                value={exception} onChange={e => setException(e.target.value)}
                placeholder="Why confirm before the required payment?" /> : <p>Only the owner can approve a payment exception.</p>))}
            <p className="small-copy muted">This does not message the client.</p>
            <Button type="submit" {...statusControls} disabled={statusControls.disabled || (!confirmed &&
              (!!invoice?.proof_pending || (needsException && (!canDelete || !exception.trim()))))}>
              {primary} booking
            </Button>
          </form>
        </Modal>
      )}
    </article>
  );
}
function BookingCalendar({ path, action }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const url = path ? new URL(path, window.location.origin).href : "";
  const googleUrl = "https://calendar.google.com/calendar/r?cid=" +
    encodeURIComponent(url.replace(/^https?:/, "webcal:"));
  async function changeLink() {
    if (path && !confirm("Regenerate the calendar link? The old link will stop updating. Subscribe again using the new link.")) return;
    setBusy(true);
    setMessage("");
    await action("/studio/calendar", {}, "POST", path ? "Calendar link regenerated" : "Calendar link created");
    setBusy(false);
  }
  return (
    <details className="panel padded booking-calendar">
      <summary>Calendar subscription</summary>
      <p>Subscribe once to see new bookings, changes, and cancellations. Google Calendar controls when it refreshes, so updates may not appear right away.</p>
      <p>Keep this link private. Anyone with it can see booking details.</p>
      {path && (
        <Field label="Calendar subscription URL" value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
      )}
      <div className="button-row">
        {path && (
          <>
            <a className="button" href={googleUrl} target="_blank" rel="noreferrer">
              <CalendarDays size={16} aria-hidden="true" /> Subscribe in Google Calendar
            </a>
            <Button type="button" secondary onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setMessage("Calendar link copied.");
              } catch {
                setMessage("Could not copy automatically. Select and copy the subscription URL above.");
              }
            }}>
              <Copy size={16} aria-hidden="true" /> Copy subscription URL
            </Button>
          </>
        )}
        <Button type="button" secondary={!!path} onClick={changeLink} disabled={busy}>
          {path ? "Regenerate link" : "Create subscription link"}
        </Button>
      </div>
      {message && <div className="small-copy muted" role="status">{message}</div>}
    </details>
  );
}

function Bookings({ data, action, invoiceFromBooking, selected, onShowAll, onOpenBooking }) {
  const [view, setView] = useState("List");
  const [filter, setFilter] = useState("All"),
    [search, setSearch] = useState("");
  const all = useRef(null);
  const detail = useRef(null);
  useLayoutEffect(() => {
    if (!selected) return;
    detail.current.querySelector("[data-booking-name]")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [selected?.id]);
  if (selected) return (
    <section ref={detail} aria-label="Booking details">
      <button type="button" className="text-button booking-back" onClick={onShowAll}>
        <ArrowLeft size={16} aria-hidden="true" /> All bookings
      </button>
      <div className="panel">
        <BookingList focused rows={[selected]} data={data} action={action} invoiceFromBooking={invoiceFromBooking} />
      </div>
    </section>
  );
  const rows = data.bookings.filter(
    (b) =>
      (filter === "All" || (filter === "Change requests" ? b.changeRequest : b.status === filter.toLowerCase())) &&
      `${b.name} ${b.phone} ${b.service_name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const hasFilter = filter !== "All" || search.trim() !== "";
  return (
    <section className="panel">
      <div className="calendar-view-bar">
        <div className="booking-switch" role="group" aria-label="Bookings view">
          {["List", "Month"].map((option) => (
            <button key={option} type="button"
              aria-pressed={view === option} onClick={() => setView(option)}>
              {option}
            </button>
          ))}
        </div>
      </div>
      {view === "Month" ? (
        <StudioMonthCalendar data={data} action={action} renderBooking={(booking) => (
          <BookingList rows={[booking]} data={data} action={action} invoiceFromBooking={invoiceFromBooking} onOpenBooking={onOpenBooking} />
        )} />
      ) : (
        <>
          <div className="list-toolbar">
            <div className="filter-row compact" role="group" aria-label="Booking status">
              {["All", "Change requests", "Pending", "Confirmed", "Completed", "Cancelled"].map(
                (x) => (
                  <button
                    type="button"
                    className={"filter " + (filter === x ? "active" : "")}
                    aria-pressed={filter === x}
                    ref={x === "All" ? all : undefined}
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
              <Search size={17} aria-hidden="true" />
              <input
                placeholder="Search clients…"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          <p className="sr-only" role="status">{rows.length} {rows.length === 1 ? "booking" : "bookings"} found</p>
          <BookingList
            rows={rows}
            data={data}
            action={action}
            invoiceFromBooking={invoiceFromBooking}
            onOpenBooking={onOpenBooking}
            empty={
              <Empty
                title={hasFilter ? "No matching bookings" : "No bookings yet"}
                description={
                  hasFilter
                    ? `No bookings match ${filter !== "All" ? `status “${filter}”` : "your search"}${search.trim() ? ` for “${search.trim()}”` : ""}.`
                    : "Add a booking from WhatsApp or wait for a request from your booking page."
                }
                action={
                  hasFilter ? (
                    <Button
                      type="button"
                      secondary
                      onClick={() => {
                        setFilter("All");
                        setSearch("");
                        all.current?.focus();
                      }}
                    >
                      Clear filters and search
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        </>
      )}
    </section>
  );
}
function invoiceStatus(i, today) {
  if (i.cancelled_at || i.booking_status === "cancelled") return "cancelled";
  if (i.paid >= i.amount) return "paid";
  if (i.paid > 0) return "partial";
  return i.due < today ? "overdue" : "unpaid";
}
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
                  <button type="button" className="table-link" onClick={fromTrigger(() => onView(i.id))}>
                    {i.client}
                  </button>
                  <small>{i.id}{i.collaboration && " · " + i.collaboration.brand}</small>
                </td>
                <td>
                  {dateLabel(i.date)}
                  {invoiceStatus(i, today) !== "cancelled" && <small>{i.paid < i.amount && i.due < today ? "Overdue" : "Due"} {dateLabel(i.due)}</small>}
                  {i.proof_pending && <strong>Review transfer</strong>}
                </td>
                <td><Badge status={invoiceStatus(i, today)} /></td>
                <td className="number">{money(i.amount, currency)}</td>
                <td className="number">{money(activeInvoice(i) ? i.amount - i.paid : 0, currency)}</td>
                <td>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={"View invoice for " + i.client}
                    onClick={fromTrigger(() => onView(i.id))}
                  >
                    <ArrowUpRight size={18} aria-hidden="true" />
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
            <small>{i.id}{i.collaboration && " · " + i.collaboration.brand} · {dateLabel(i.date)}{invoiceStatus(i, today) !== "cancelled" && (i.paid < i.amount && i.due < today ? " · Overdue " : " · Due ") + dateLabel(i.due)}</small>
            {i.proof_pending && <strong>Review transfer</strong>}
            <dl>
              <div>
                <dt>Total</dt>
                <dd>{money(i.amount, currency)}</dd>
              </div>
              {activeInvoice(i) && <div>
                <dt>Balance due</dt>
                <dd>{money(i.amount - i.paid, currency)}</dd>
              </div>}
            </dl>
            <Button
              type="button"
              secondary
              className="small"
              onClick={fromTrigger(() => onView(i.id))}
              aria-label={`View invoice for ${i.client}`}
            >
              View invoice <ArrowUpRight size={16} aria-hidden="true" />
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
  const all = useRef(null);
  const active = data.invoices.filter(activeInvoice);
  const rows = data.invoices.filter(
    (i) =>
      (filter === "All" ||
        filter === (!activeInvoice(i) ? "Cancelled" : i.paid < i.amount ? "Unpaid" : "Paid")) &&
      `${i.client} ${i.id} ${i.collaboration?.brand || ""} ${i.collaboration?.campaign || ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="invoice-summary">
        <span>{plural(data.invoices.length, "invoice")}</span>
        <span>
          <i className="dot" aria-hidden="true" />{" "}
          {active.filter((i) => i.paid >= i.amount).length} paid
        </span>
        <span>
          {money(
            active.reduce((n, i) => n + i.amount - i.paid, 0),
            data.settings.currency,
          )}{" "}
          outstanding
        </span>
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <div className="filter-row compact" role="group" aria-label="Invoice status">
            {["All", "Unpaid", "Paid", "Cancelled"].map((x) => (
              <button
                type="button"
                className={"filter " + (filter === x ? "active" : "")}
                aria-pressed={filter === x}
                ref={x === "All" ? all : undefined}
                onClick={() => setFilter(x)}
                key={x}
              >
                {x}
              </button>
            ))}
          </div>
          <label className="search">
            <span>Search invoices</span>
            <Search size={17} aria-hidden="true" />
            <input
              placeholder="Search invoices…"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <p className="sr-only" role="status">{rows.length} {rows.length === 1 ? "invoice" : "invoices"} found</p>
        {rows.length ? (
          <InvoiceTable
            rows={rows}
            currency={data.settings.currency}
            onView={onView}
            today={data.today}
          />
        ) : data.invoices.length ? (
          <Empty
            icon={ReceiptText}
            title="No matching invoices"
            description={`Status: ${filter}.${search ? ` Search: “${search}”.` : ""}`}
            action={
              <Button type="button" secondary onClick={() => {
                setFilter("All");
                setSearch("");
                all.current?.focus();
              }}>Clear filters and search</Button>
            }
          />
        ) : (
          <Empty
            icon={ReceiptText}
            title="No invoices yet"
            description="Create an invoice to record payments and track the balance."
            action={
              <Button type="button" secondary onClick={onNew}>
                <Plus size={16} aria-hidden="true" /> Create invoice
              </Button>
            }
          />
        )}
      </section>
    </>
  );
}
function InvoiceForm({ initial, currency, data, onClose, onSave }) {
  const [values, setValues] = useState(() => ({
    ...initial, amount: initial.breakdown?.base ?? (initial.transport_fee != null ? initial.amount - initial.transport_fee : initial.amount),
    transport: initial.breakdown?.transport ?? initial.transport_fee ?? initial.transport ?? "",
    discount: initial.breakdown?.discount ?? "", items: initial.breakdown?.items ?? [],
  })),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  const editing = Boolean(initial.id);
  const linked = Boolean(values.booking_id);
  const managedBooking = linked && (!editing || initial.transport_fee != null || Boolean(initial.breakdown));
  const [source, setSource] = useState(initial.booking_id ? `booking:${initial.booking_id}` : "");
  const profiles = data.tools?.clients?.value ?? [];
  const available = data.bookings.filter(b => !b.deletedInvoice && b.status !== "cancelled" &&
    !data.invoices.some(i => i.booking_id === b.id));
  function selectSource(key) {
    setSource(key);
    const booking = available.find(b => key === `booking:${b.id}`);
    const client = profiles.find(c => key === `client:${c.id}`);
    setValues({
      ...emptyInvoice(data.today), transport: "", discount: "", items: [],
      ...(booking && bookingBill(booking, data.today)),
      ...(client && { client:client.name, email:client.email, phone:client.phone }),
    });
  }
  const breakdown = {
    base: Number(values.amount), transport: Number(values.transport), discount: Number(values.discount),
    items: values.items.map(item => ({ ...item, price:Number(item.price), quantity:Number(item.quantity) })),
  };
  const total = invoiceTotal(breakdown.base, breakdown);
  const terms = values.due <= data.today || (values.appointment_date && balanceDeadline(values.appointment_date) <= data.today)
    ? "full" : values.payment_mode || (linked ? "deposit" : "full");
  const preview = { ...values, id: initial.id ?? "Preview", amount:total, paid:Number(values.paid),
    payment_mode:terms, breakdown, bank_details:editing ? initial.bank_details : data.settings.bankDetails };
  function updateItem(index, changes) {
    change("items", values.items.map((item, i) => i === index ? { ...item, ...changes } : item));
  }
  const [collab, setCollab] = useState(Boolean(initial.collaboration));
  const issuer = data.tools?.issuer?.value[0];
  const brands = data.tools?.brands?.value ?? [];
  const [draft, setDraft] = useState(() => initial.collaboration ? {
    ...emptyCollaboration, ...initial.collaboration,
    issuer: initial.collaboration.issuer || data.settings.businessName,
    quantityLabel: initial.collaboration.quantityLabel ?? "",
    deduction: initial.collaboration.pph21 ? null : initial.collaboration.deduction,
    items: initial.collaboration.items.map((item, key) => ({
      ...item, key, quantity: item.quantity ?? 1,
      amount: item.netAmount ?? item.grossLineAmount ?? item.unitAmount ?? item.amount,
      grossAmountField: item.grossLineAmount == null ? "unitAmount" : "grossLineAmount",
    })),
  } : {
    ...emptyCollaboration, issuer:issuer?.name || data.settings.businessName, issuerAddress:issuer?.address || "",
    signer:issuer?.signer, role:issuer?.role, city:issuer?.city,
    ...(issuer?.npwp && { tax:{ issuerNpwp:issuer.npwp } }),
  });
  function selectBrand(id) {
    const profile = brands.find(row => row.id === id);
    setValues(old => ({ ...old, client:profile?.name || "", phone:profile?.phone || "", email:profile?.email || "" }));
    setDraft(old => ({
      ...old, brandId:id, brand:profile?.brand || profile?.name || "", address:profile?.address || "",
      contact:profile?.finance || profile?.contact || "", paymentTerms:profile?.paymentTerms || "",
      tax:old.tax || profile?.npwp ? { ...old.tax, clientNpwp:profile?.npwp || "" } : undefined,
    }));
  }
  const [posting, setPosting] = useState(initial.posting_date ?? "");
  const [shoot, setShoot] = useState(initial.shoot ?? null);
  const [agreedDue, setAgreedDue] = useState(editing ? initial.due : "");
  const invoiceDates = (
      <div className="form-grid">
        <Field
          label="Invoice date"
          type="date"
          readOnly={managedBooking}
          value={values.date}
          required
          onChange={(e) => change("date", e.target.value)}
        />
        <Field
          label="Due date"
          type="date"
          readOnly={managedBooking}
          value={collab ? agreedDue : values.due}
          min={values.date}
          required
          onChange={(e) => collab ? setAgreedDue(e.target.value) : change("due", e.target.value)}
        />
      </div>
  );
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(collab ? {
        client: values.client, phone: values.phone, email: values.email,
        date: values.date, due: agreedDue, collaboration: collaborationPayload(draft),
        ...(!editing && { shoot, posting_date: posting }),
      } : {
        client: values.client, phone: values.phone, email: values.email,
        date: values.date, due: values.due, description: values.description,
        amount: total, payment_mode:terms, breakdown: editing && linked && !managedBooking ? undefined : breakdown,
        booking_id: values.booking_id,
        appointment_date: values.appointment_date,
        ...(!editing && { paid: Number(values.paid) }),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={editing ? "Edit invoice" : collab ? "Invoice Kolaborasi" : "New invoice"} onClose={onClose}>
      {!editing && !linked && <section className="filter-row" role="group" aria-label="Invoice type">
        {["Standard", "Kolaborasi"].map((name) => (
          <button key={name} type="button" className={"filter" + (collab === (name === "Kolaborasi") ? " active" : "")}
            aria-pressed={collab === (name === "Kolaborasi")} onClick={() => {
              if (collab !== (name === "Kolaborasi")) {
                selectSource("");
                if (collab) selectBrand("");
              }
              setCollab(name === "Kolaborasi"); setError("");
            }}>
            {name}
          </button>
        ))}
      </section>}
      <form onSubmit={submit}>
        {!editing && !collab && <Field label="Start from">
          <select value={source} onChange={e => selectSource(e.target.value)}>
            <option value="">New client</option>
            <optgroup label="Bookings without an invoice">
              {available.map(b => <option key={b.id} value={`booking:${b.id}`}>{b.name} · {b.date} · {b.service_name}</option>)}
            </optgroup>
            <optgroup label="Client Book">
              {profiles.map(c => <option key={c.id} value={`client:${c.id}`}>{c.name} · {c.phone}</option>)}
            </optgroup>
          </select>
        </Field>}
        {collab && !editing && brands.length > 0 && <Field label="Brand Book">
          <select value={draft.brandId || ""} onChange={e => selectBrand(e.target.value)}>
            <option value="">Enter billing details manually</option>
            {brands.map(c => <option key={c.id} value={c.id}>{c.name} · {c.brand}</option>)}
          </select>
        </Field>}
        <section className={collab ? "form-grid billing-parties" : "form-grid"}>
          <Field
            label={collab ? "Billed To (company or agency)" : "Client name"}
            readOnly={managedBooking}
            value={values.client}
            maxLength={100}
            required
            onChange={(e) => change("client", e.target.value)}
          />
          {collab && <Field label="Billed By (service provider)">
            <textarea rows={1} required maxLength={200} value={draft.issuer}
              onChange={e => setDraft({ ...draft, issuer:e.target.value })} />
          </Field>}
          {collab && <p className="field-hint">
            Use the legal names in the agreement. Both appear on the invoice and every receipt.
          </p>}
          <Field
            label="WhatsApp number"
            readOnly={managedBooking && editing}
            placeholder="+62 812 3456 7890"
            type="tel"
            value={values.phone}
            onChange={(e) => change("phone", e.target.value)}
          />
        </section>
        <p className="field-hint">
          Include country code for WhatsApp. Indonesian numbers starting with 0
          use +62.
        </p>
        <Field
          label="Client email (optional)"
          readOnly={managedBooking && editing}
          type="email"
          value={values.email}
          onChange={(e) => change("email", e.target.value)}
        />
        {collab ? <>
          <CollaborationFields draft={draft} onChange={setDraft} currency={currency}
            isOwner={Object.hasOwn(data, "calendarPath")}
            shoot={shoot} onShoot={setShoot} posting={posting} onPosting={setPosting}
            showSchedule={!editing} />
          {invoiceDates}
        </> : <>
          {!linked && <Field label="Use a package">
            <select value="" onChange={e => {
              const service = data.services.find(item => String(item.id) === e.target.value);
              if (service) setValues({ ...values, description:service.name, amount:String(service.price) });
            }}>
              <option value="">Select a service or enter it below</option>
              {data.services.filter(s => s.active).map(s => <option key={s.id} value={s.id}>{s.name} · {money(s.price, currency)}</option>)}
            </select>
          </Field>}
          <Field label="Service / invoice items">
            <textarea
              value={values.description}
              readOnly={managedBooking}
              placeholder={"Bridal makeup: 1 session\nTravel fee: included"}
              maxLength={1000}
              required
              onChange={(e) => change("description", e.target.value)}
            />
          </Field>
          <div className="form-grid">
            <MoneyField
              label={`Service price (${currency})`}
              readOnly={managedBooking}
              currency={currency}
              type="number"
              min="1"
              step="1"
              max="1000000000"
              value={values.amount}
              required
              onChange={(e) => change("amount", e.target.value)}
            />
            {!editing && <MoneyField
              label={`Already paid (${currency})`}
              currency={currency}
              type="number"
              min="0"
              step="1"
              max={total || 1000000000}
              value={values.paid}
              required
              onChange={(e) => change("paid", e.target.value)}
            />}
          </div>
          {(!linked || managedBooking) && <>
            {values.items.map((item, index) => <fieldset className="bill-extra" key={index}>
              <legend>Additional item {index + 1}</legend>
              <Field label="Description" value={item.description} required maxLength={150}
                onChange={e => updateItem(index, {description:e.target.value})} />
              <section className="form-grid">
                <Field label="Quantity" type="number" required min="1" max="100" value={item.quantity}
                  onChange={e => updateItem(index, {quantity:e.target.value})} />
                <MoneyField label="Unit price" currency={currency} required value={item.price}
                  onChange={e => updateItem(index, {price:e.target.value})} />
              </section>
              <button type="button" className="text-button" onClick={() => change("items", values.items.filter((_, i) => i !== index))}>Remove item</button>
            </fieldset>)}
            <Button type="button" secondary disabled={values.items.length >= 20}
              onClick={() => change("items", [...values.items, { description:"", quantity:1, price:"" }])}>Add item</Button>
            <section className="form-grid">
              <MoneyField label={linked ? "Transport fee (0 if waived)" : "Transport fee"} currency={currency}
                required={linked} value={values.transport} onChange={e => change("transport", e.target.value)} />
              <MoneyField label="Discount" currency={currency} value={values.discount} onChange={e => change("discount", e.target.value)} />
            </section>
          </>}
          {invoiceDates}
          <PaymentTerms date={values.appointment_date} today={data.today} due={values.due} mode={terms}
            onChange={value => change("payment_mode", value)} />
          <section className="invoice-total">
            Total <strong>{money(total, currency)}</strong>
          </section>
          {total > 0 && preview.paid <= total && <>
            <InvoiceBalance invoice={preview} currency={currency} today={data.today} />
            <details className="bill-preview">
              <summary>Preview client invoice</summary>
              <InvoicePaper invoice={preview} settings={data.settings} today={data.today} preview />
            </details>
          </>}
          {linked && <p className="small-copy">Check availability before sharing. Only enter payments verified against your bank records.</p>}
        </>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="full" disabled={busy}>
          {editing ? (busy ? "Saving…" : "Save changes") : busy ? "Creating invoice…" : "Create invoice"}
          <ArrowRight size={17} aria-hidden="true" />
        </Button>
        <p className="muted small-copy">
          You can send the invoice through WhatsApp after creating it. Payments
          are recorded manually, not charged online.
        </p>
      </form>
    </Modal>
  );
}
function invoiceWhatsAppText(i, s, reminder = false) {
  const isIndonesian = clientLanguage === "id";
  const payment = invoicePayment(i, todayAtStudio(s.timezone || DEFAULT_STUDIO_TIMEZONE));
  const amount = (value) => money(value, s.currency, isIndonesian ? "id-ID" : undefined);
  return invoiceDraftText({
    client: i.client, studio: s.businessName, ref: i.id,
    brand: i.collaboration?.brand, reminder,
    now: payment.now && !payment.deferred ? amount(payment.now) : "", deposit: payment.deposit, settled: !payment.balance,
    full: i.payment_mode === "full" || (!payment.deposit && payment.now > 0 && i.paid < Math.ceil(i.amount / 2)),
    reviewing: i.proof_pending,
    items: i.collaboration ? "" : clientText(i.description),
    schedule: i.appointment_date && i.appointment_time
      ? `${isIndonesian ? indonesianDateLabel(i.appointment_date) + " pukul " : i.appointment_date + " "}${i.appointment_time} ${timezoneLabel(s.timezone)}`
      : "",
    total: amount(i.amount), paid: amount(i.paid), balance: amount(i.amount - i.paid),
    due: isIndonesian ? indonesianDateLabel(i.due) : i.due ? dateLabel(i.due, { year: "numeric" }) : "",
    bank: i.bank_details, status: i.booking_status, url: `${location.origin}/invoice/${i.token}`,
  }, clientLanguage, invoiceCancellationNotice);
}
async function openInvoiceWhatsApp(i, s, action, reportError) {
  reportError("");
  const win = window.open(
    `https://wa.me/${whatsapp(i.phone)}?text=${encodeURIComponent(invoiceWhatsAppText(i, s))}`,
    "_blank",
  );
  if (!win) {
    reportError(
      "Your browser blocked WhatsApp. Allow pop-ups or copy the invoice link instead.",
    );
    return;
  }
  win.opener = null;
  await action(
    "/invoices/" + i.id + "/share",
    {},
    "POST",
    "WhatsApp opened. Send the message in WhatsApp.",
    reportError,
  );
}
function InvoiceBalance({ invoice, currency, today }) {
  const ref = useStepFeedback(invoice.paid);
  const payment = invoicePayment(invoice, today);
  return <dl className="invoice-balance" ref={ref} aria-live="polite">
    <dt>Paid</dt><dd>{money(invoice.paid, currency)}</dd>
    <dt>Balance due</dt><dd>{money(invoice.amount - invoice.paid, currency)}</dd>
    {payment.deferred && <><dt>Final payment due</dt><dd>{dateLabel(invoice.due)}</dd></>}
    {payment.deposit && !invoice.proof_pending && <>
      <dt>Deposit due now</dt><dd><strong>{money(payment.now, currency)}</strong></dd>
    </>}
  </dl>;
}

function usePaymentDraft(timezone) {
  const [payment, setPayment] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => todayAtStudio(timezone));
  return { payment, setPayment, paymentDate, setPaymentDate };
}

function PaymentForm({ invoice: i, settings: s, action, paymentForm, draft, busy, setBusy, setError, onRecorded }) {
  const { payment, setPayment, paymentDate, setPaymentDate } = draft;
  async function pay(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const ok = await action(
        "/invoices/" + i.id + "/payment",
        { amount: Number(payment), date: paymentDate },
        "PATCH",
        (result) => result.confirmed ? "Payment recorded. Booking confirmed" : "Payment recorded",
        setError,
      );
      if (ok) {
        setPayment("");
        setPaymentDate(todayAtStudio(s.timezone));
        onRecorded(ok.confirmError ? `Payment recorded, but the booking is still pending: ${ok.confirmError}` : "", i.paid + Number(payment));
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={paymentForm} className="payment-form" onSubmit={pay}>
      <MoneyField label={`Record payment (${s.currency})`} currency={s.currency}
        min="1" step="1" max={i.amount - i.paid} value={payment}
        onChange={(e) => setPayment(e.target.value)} placeholder="Amount received" required />
      <Field label="Payment date" type="date" value={paymentDate}
        onChange={(e) => setPaymentDate(e.target.value)} required />
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Record payment"} <Check size={16} aria-hidden="true" />
      </Button>
    </form>
  );
}

function BookingSheet({ booking, invoice, settings, action, onClose, onEdit, onOpen }) {
  const draft = usePaymentDraft(settings.timezone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [recording, setRecording] = useState(true);
  const needsConfirmation = !invoice && !booking.deletedInvoice && booking.status === "pending";
  const awaitingBalance = receipt && invoice && invoice.paid < receipt.expectedPaid;
  const outstanding = invoice && invoice.paid < invoice.amount;
  const showForm = recording && outstanding && !invoice.proof_pending;
  const phone = invoice?.phone || booking.phone;
  return <BottomSheet isOpen label={`Payments for ${booking.name}`} height="hug" padding={5}
    purpose={busy ? "required" : "info"} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <section className="booking-sheet">
      <header>
        <h2>{booking.name}</h2>
        <Button secondary disabled={busy} onClick={onClose}>Done</Button>
      </header>
      <p>{booking.service_name} · {dateLabel(booking.date)} · {booking.time}</p>
      {booking.deletedInvoice ? <p>Invoice deleted. The booking is still on the calendar.</p> : needsConfirmation ? <>
        <p>Review the transport fee and issue an invoice before recording a payment.</p>
        <Button onClick={onOpen}>Review booking</Button>
      </> : !invoice ? <>
        <p>Set the transport fee to issue an invoice before recording a payment.</p>
        <Button onClick={onEdit}>Edit booking</Button>
      </> : invoice.cancelled_at ? <p>This invoice was cancelled.</p> : awaitingBalance ?
        <p role="alert">Payment recorded. Refresh Studio for the updated balance before sharing this invoice.</p> : <>
        <p>Invoice {invoice.id} · {money(invoice.amount, settings.currency)}</p>
        <InvoiceBalance invoice={invoice} currency={settings.currency} today={todayAtStudio(settings.timezone)} />
        {invoice.proof_pending && <Button secondary onClick={onEdit}>Review transfer</Button>}
        {receipt && <p role="status" className={receipt.note ? "studio-warning-note" : undefined}>
          {receipt.note || "Payment recorded."}
        </p>}
        {showForm && <PaymentForm invoice={invoice} settings={settings} action={action} draft={draft}
          busy={busy} setBusy={setBusy} setError={setError} onRecorded={(note, expectedPaid) => {
            setReceipt({ note, expectedPaid });
            setRecording(false);
          }} />}
        {error && <p className="error" role="alert">{error}</p>}
        {validWhatsApp(phone) ? <>
          <Button secondary={showForm} disabled={busy} onClick={() =>
            openInvoiceWhatsApp({ ...invoice, phone }, settings, action, setError)}>
            <MessageCircle size={17} aria-hidden="true" /> Open invoice in WhatsApp
          </Button>
          <small>Review the draft and tap Send in WhatsApp.</small>
        </> : <p>No valid WhatsApp number. Open the booking to access the invoice link.</p>}
        {outstanding && !recording && !invoice.proof_pending && <Button secondary onClick={() => setRecording(true)}>Record another payment</Button>}
      </>}
      {!needsConfirmation && <button type="button" className="text-button" disabled={busy} onClick={onOpen}>Open full booking</button>}
    </section>
  </BottomSheet>;
}

function InvoiceDetail({ invoice: i, settings: s, onClose, origin, action, payments, refunds, expenses, onEditBooking, onEditInvoice, recordPayment, isOwner }) {
  const draft = usePaymentDraft(s.timezone);
  const [error, setError] = useState(""),
    [copied, setCopied] = useState(false),
    [thanks, setThanks] = useState(false),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false),
    [confirmCancel, setConfirmCancel] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [correction, setCorrection] = useState(null),
    [confirmNote, setConfirmNote] = useState("");
  const heading = useRef(null);
  const paymentForm = useRef(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    const amount = recordPayment && paymentForm.current?.querySelector("input");
    (amount || heading.current)?.focus();
  }, [preview]);
  if (!i) return null;
  const url = `${location.origin}/invoice/${i.token}`;
  const cancelled = i.cancelled_at || i.booking_status === "cancelled";
  const hasPayments = i.paid > 0 || payments.some((p) => !p.voided_at);
  const hasPaymentHistory = i.paid > 0 || payments.length > 0;
  const share = () => openInvoiceWhatsApp(i, s, action, setError);
  if (preview) return (
    <section className="owner-invoice">
      <Button secondary onClick={() => setPreview(false)}><ArrowLeft size={16} aria-hidden="true" /> Back to invoice details</Button>
      <h1 ref={heading} tabIndex={-1}>Client invoice preview</h1>
      <InvoicePaper invoice={i} settings={s} payments={payments.filter((p) => !p.voided_at)} />
      <a className="button secondary" href={url} target="_blank" rel="noreferrer">
        <Download size={16} aria-hidden="true" /> View / save PDF
      </a>
      <p className="small-copy muted">This link is private. Share it only with the intended client.</p>
    </section>
  );
  return (
    <section className="owner-invoice">
      <Button secondary onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Back to {origin}</Button>
      <div>
        <h1 ref={heading} tabIndex={-1}>Invoice details.</h1>
        <p>{i.client} · {i.id}</p>
      </div>
      {!i.booking_id && <>
        <div className="button-row" role="group" aria-label="Invoice actions">
          <Button secondary onClick={() => setPreview(true)}>Preview client invoice</Button>
          {isOwner && !cancelled && <button type="button" className="text-button" disabled={busy || hasPayments}
            aria-describedby={hasPayments ? "invoice-payment-lock" : undefined}
            onClick={fromTrigger(() => setConfirmCancel(true))}>Cancel invoice</button>}
        </div>
        {isOwner && !cancelled && hasPayments && <p className="small-copy muted" id="invoice-payment-lock">
          You can’t cancel an invoice with a recorded payment.
        </p>}
        {isOwner && confirmCancel && !cancelled && <CancelInvoiceDialog invoice={i} currency={s.currency} hasPayments={hasPayments}
          action={action} onClose={() => setConfirmCancel(false)} />}
        {i.collaboration && <CollaborationSchedule invoice={i} action={action} />}
        {isOwner && i.collaboration && !cancelled && hasPaymentHistory &&
          <TaxReferenceEditor key={JSON.stringify(i.collaboration.taxRefs)} invoice={i} action={action} />}
      </>}
      <section className="button-row" role="group" aria-label="Manage invoice">
        {!cancelled && !hasPaymentHistory && !i.proof_pending && (isOwner || !(i.collaboration?.tax || i.collaboration?.taxRefs)) &&
          <Button secondary onClick={fromTrigger(() => onEditInvoice(i))}>Edit invoice</Button>}
        {i.booking_id && <Button secondary onClick={fromTrigger(() => onEditBooking(i.booking_id))}>Edit booking</Button>}
        {isOwner && !refunds.length && <button type="button" className="text-button invoice-delete-action" disabled={busy}
          onClick={fromTrigger(() => setConfirmDelete(true))}>Delete invoice</button>}
      </section>
      {confirmDelete && <DeleteInvoiceDialog invoice={i} payments={payments} action={action}
        onClose={() => setConfirmDelete(false)} onDeleted={onClose} />}
      <section className="panel padded owner-invoice-summary" aria-label="Invoice summary">
        <Badge status={cancelled ? "cancelled" : i.paid >= i.amount ? "paid" : i.paid > 0 ? "part-paid" : "unpaid"} />
        {i.cancelled_at ? <p>The client link shows this invoice as cancelled. No payment is due.</p>
          : cancelled ? <p>{invoiceCancellationNotice}</p> : <InvoiceBalance invoice={i} currency={s.currency} today={todayAtStudio(s.timezone)} />}
        {!cancelled && !hasPaymentHistory && !i.collaboration && !i.proof_pending &&
          <PaymentTerms date={i.appointment_date} today={todayAtStudio(s.timezone)} due={i.due}
            mode={i.payment_mode || (i.booking_id ? "deposit" : "full")} disabled={busy}
            onChange={async mode => {
              setBusy(true);
              await action(`/invoices/${i.id}/terms`, {payment_mode:mode}, "PATCH", "Payment terms updated", setError);
              setBusy(false);
            }} />}
        {!cancelled && i.proof_pending && <TransferReview key={i.proof?.id} invoice={i} currency={s.currency}
          expected={invoicePayment(i,todayAtStudio(s.timezone)).now}
          action={action} onRecorded={note => { setThanks(true); setConfirmNote(note); }} />}
        {!cancelled && !i.proof_pending && i.paid < i.amount && (
          <PaymentForm invoice={i} settings={s} action={action} paymentForm={paymentForm} draft={draft}
            busy={busy} setBusy={setBusy} setError={setError} onRecorded={(note) => {
              setThanks(true);
              setConfirmNote(note);
            }} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {confirmNote && <p className="studio-warning-note" role="status">{confirmNote}</p>}
      </section>
      {i.booking_id && <Button secondary onClick={() => setPreview(true)}>Preview client invoice</Button>}
      {isOwner && (i.collaboration?.tax?.issuerNpwp || i.collaboration?.tax?.clientNpwp) &&
        <p className="small-copy">Studio PDFs include full NPWPs. Share them only with the intended finance contact. The client link masks both numbers.</p>}
      <InvoiceDocuments studio={isOwner} invoice={i} settings={s} receipts={payments.filter(p => !p.voided_at).reverse()} today={todayAtStudio(s.timezone)} />
      {isOwner && <React.Suspense fallback={<p>Loading records...</p>}>
        <StudioLedger invoice={i} settings={s} refunds={refunds} expenses={expenses} action={action} />
      </React.Suspense>}
      <InvoicePaymentHistory
        currency={s.currency}
        payments={payments}
        onVoid={refunds.length ? undefined : (p, opener) => {
          opener.focus({ preventScroll: true });
          setCorrection(p);
        }}
      />
      {correction && <CorrectPaymentDialog payment={correction} currency={s.currency} cancelled={cancelled} action={action}
        onClose={() => setCorrection(null)}
        onSaved={() => {
          setThanks(false);
          setCorrection(null);
        }} />}
      {!i.cancelled_at && <div className="invoice-share">
        <h3>Share invoice</h3>
        <p>Review the draft in WhatsApp, then tap Send. Share the private link only with this client.</p>
        <div className="button-row">
          <Button type="button" secondary={!cancelled && i.paid < i.amount} onClick={share} disabled={!i.phone}>
            <MessageCircle size={17} aria-hidden="true" /> Open in WhatsApp
          </Button>
          <Button
            type="button"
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
            <Copy size={16} aria-hidden="true" />
            {copied ? "Link copied" : "Copy link"}
          </Button>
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
          Studio doesn’t track delivery.
        </p>
      </div>}
      {!i.cancelled_at && thanks && validWhatsApp(i.phone) && (
        <div className="payment-thanks" role="status">
          <p>
            <strong>Payment recorded.</strong> Let {i.client} know it arrived.
          </p>
          <a
            className="button secondary small"
            href={`https://wa.me/${whatsapp(i.phone)}?text=${encodeURIComponent(i.collaboration
              ? clientLanguage === "id" ? `Terima kasih, pembayaran untuk invoice ${i.id} telah kami terima.` : `Thank you, we received your payment for invoice ${i.id}.`
              : paymentThanksText)}`}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={16} aria-hidden="true" /> Open thank-you draft
          </a>
        </div>
      )}
    </section>
  );
}
function DeleteInvoiceDialog({ invoice, payments, action, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [releaseSchedule, setReleaseSchedule] = useState(false);
  const { shoot, posting_date: posting } = invoice;
  const requiresDelete = invoice.paid > 0 || payments.length > 0;
  async function submit(e) {
    e.preventDefault();
    if (busy || (requiresDelete && confirmation !== "DELETE")) return;
    setBusy(true);
    try {
      if (await action("/invoices/" + invoice.id, {
        confirmation, releaseSchedule, expectedPaid: invoice.paid, expectedPaymentCount: payments.length,
      }, "DELETE", "Invoice deleted", setError)) onDeleted();
    } finally {
      setBusy(false);
    }
  }
  return <Dialog aria-label="Delete invoice?" isOpen purpose={busy ? "required" : "form"}
    onOpenChange={(open) => { if (!open && !busy) onClose(); }} padding={5}>
    <form className="studio-confirm" onSubmit={submit}>
      <h2>Delete invoice?</h2>
      <p className="status-dialog-summary">{invoice.client} · {invoice.id}</p>
      <p className="studio-warning-note invoice-delete-warning"><strong>You can’t undo this.</strong>{" "}
        Deleting this invoice disables the client link. Studio keeps any linked booking and payment history. No refund will be issued.</p>
      {(shoot || posting) && <label className="checkbox-field">
        <input type="checkbox" checked={releaseSchedule} disabled={busy} onChange={(e) => setReleaseSchedule(e.target.checked)} />
        {shoot && "Release the shoot time"}{posting && (shoot ? " and remove the posting deadline" : "Remove the posting deadline")}
      </label>}
      {requiresDelete && <Field label="Type DELETE to confirm" value={confirmation} disabled={busy}
        autoComplete="off" required onChange={(e) => setConfirmation(e.target.value)} />}
      {error && <p className="error" role="alert">{error}</p>}
      <footer className="button-row">
        <Button type="button" secondary disabled={busy} onClick={onClose}>Keep invoice</Button>
        <Button type="submit" className="invoice-delete-confirm" disabled={busy || (requiresDelete && confirmation !== "DELETE")}>
          {busy ? "Deleting…" : "Delete invoice"}
        </Button>
      </footer>
    </form>
  </Dialog>;
}

function CancelInvoiceDialog({ invoice, currency, hasPayments, action, onClose }) {
  const [releaseSchedule, setReleaseSchedule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { shoot, posting_date: posting } = invoice;
  async function cancel() {
    if (busy) return;
    setBusy(true);
    try {
      if (await action("/invoices/" + invoice.id + "/cancel", invoice.collaboration ? { releaseSchedule } : {}, "POST",
        "Invoice cancelled", setError)) onClose();
    } finally {
      setBusy(false);
    }
  }
  const feedback = useStepFeedback(releaseSchedule);
  return <Dialog aria-label="Cancel invoice?" isOpen purpose={busy ? "required" : "form"}
    onOpenChange={(open) => { if (!open && !busy) onClose(); }} padding={5}>
    <section className="studio-confirm">
      <h2>Cancel invoice?</h2>
      <p className="status-dialog-summary">{invoice.client} · {invoice.id} · {money(invoice.amount, currency)}</p>
      <p>The invoice will stay in Studio. The client link will show “Cancelled” without payment instructions. You can’t undo this.</p>
      {(shoot || posting) && <>
        <section className="cancel-schedule" aria-live="polite" ref={feedback}>
          <strong>{invoice.collaboration.brand} · {releaseSchedule ? "Release schedule" : "Keep schedule"}</strong>
          {shoot && <p>Shoot · {dateLabel(shoot.date, { year: "numeric" })} · {shoot.start}–{shoot.end}</p>}
          {posting && <p>Post by {dateLabel(posting, { year: "numeric" })}</p>}
        </section>
        <label className="checkbox-field">
          <input type="checkbox" checked={releaseSchedule} disabled={busy} onChange={(e) => setReleaseSchedule(e.target.checked)} />
          <strong>{shoot && "Release the shoot"}{posting && (shoot ? " and remove" : "Remove")}{posting && " the posting deadline"}</strong>
        </label>
      </>}
      {(error || hasPayments) && <p className="error" role="alert">{error || "A payment was recorded. This invoice can’t be cancelled."}</p>}
      <footer className="button-row">
        <Button secondary disabled={busy} onClick={onClose}>Keep invoice</Button>
        <Button disabled={busy || hasPayments} onClick={cancel}>{busy ? "Cancelling…" : "Cancel invoice"}</Button>
      </footer>
    </section>
  </Dialog>;
}

function CorrectPaymentDialog({ payment, currency, cancelled, deletedInvoice, action, onClose, onSaved }) {
  const canReplace = deletedInvoice && !cancelled;
  const [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [replace, setReplace] = useState(Boolean(canReplace)),
    [amount, setAmount] = useState(payment.amount),
    [date, setDate] = useState(payment.date);
  const replacement = canReplace && replace;
  const voidOnly = cancelled || (deletedInvoice && !replacement);
  return (
    <Modal title="Correct payment" onClose={busy ? () => {} : onClose} pending={busy}>
      <form className="status-dialog-body" onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        if (reason.trim().length < 4) {
          setError("Please explain the correction.");
          return;
        }
        setBusy(true);
        setError("");
        try {
          if (await action("/payments/" + payment.id + "/void", {
            reason: reason.trim(),
            ...(replacement && { replacement: { amount: Number(amount), date } }),
          }, "POST", voidOnly ? "Payment entry voided." :
            deletedInvoice ? "Payment entry corrected." : "Payment entry corrected. Record the correct amount/date below.", setError)) onSaved();
        } finally {
          setBusy(false);
        }
      }}>
        {deletedInvoice ? <>
          <p>{cancelled ? "After cancellation, this entry can only be voided." : "Correct the recorded amount or date, or void the entry."} The invoice stays deleted. This is not a refund.</p>
          <p>The original entry stays in the audit history.</p>
          {canReplace && <Field label="Payment action">
            <select value={replace ? "correct" : "void"} onChange={(event) => setReplace(event.target.value === "correct")} disabled={busy}>
              <option value="correct">Correct amount or date</option>
              <option value="void">Void payment entry</option>
            </select>
          </Field>}
          {replacement && <div className="form-grid">
            <MoneyField label={`Corrected amount (${currency})`} currency={currency} value={amount}
              onChange={(event) => setAmount(event.target.value)} disabled={busy} required />
            <Field label="Corrected payment date" type="date" value={date}
              onChange={(event) => setDate(event.target.value)} disabled={busy} required />
          </div>}
        </> : <>
          <p>Remove {money(payment.amount, currency)} from received income and update the invoice balance. This is not a refund.</p>
          <p>The original entry stays in the audit history. {cancelled
            ? "You can’t record a replacement payment after cancellation. Only void an entry that should not count as income."
            : "After correcting it, record the right payment if needed."}</p>
        </>}
        <Field label="Correction reason">
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={200} disabled={busy} />
        </Field>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="button-row">
          <Button secondary disabled={busy} onClick={onClose}>Keep payment</Button>
          <Button type="submit" disabled={busy}>{voidOnly ? "Void payment entry" : "Correct payment"}</Button>
        </div>
      </form>
    </Modal>
  );
}
const monthName = (month, options = { month: "long", year: "numeric" }) =>
  new Date(month + "-01T12:00").toLocaleDateString("en-GB", options);
function MonthSummary({ data, month, setMonth }) {
  const currency = data.settings.currency;
  const history = monthHistory(data, month);
  const current = history.at(-1),
    previous = history.at(-2);
  const scale = Math.max(1, ...history.flatMap((m) => [m.income, m.expenses]));
  const change = current.net - previous.net;
  const pct = (value) => `${Math.round((value / scale) * 100)}%`;
  return (
    <section className="panel month-summary" aria-labelledby="month-summary-title">
      <div className="panel-heading">
        <div>
          <h2 id="month-summary-title">{monthName(month)} summary</h2>
          <p className="reminder-date">Money in by payment date, money out by expense date</p>
        </div>
      </div>
      <div className="month-summary-body">
        <dl className="month-summary-totals">
          <div>
            <dt>Money in</dt>
            <dd>{money(current.income, currency)}</dd>
          </div>
          <div>
            <dt>Money out</dt>
            <dd>{money(current.expenses, currency)}</dd>
          </div>
          <div className={current.net < 0 ? "negative" : ""}>
            <dt>Net cash flow</dt>
            <dd>{money(current.net, currency)}</dd>
            <small>
              {change === 0
                ? `Same as ${monthName(previous.month, { month: "long" })}`
                : `${money(Math.abs(change), currency)} ${change > 0 ? "more" : "less"} than ${monthName(previous.month, { month: "long" })}`}
            </small>
          </div>
        </dl>
        <div className="month-summary-categories">
          <h3>Where the money went</h3>
          {current.categories.length ? (
            <ul role="list">
              {current.categories.map((c) => (
                <li key={c.category}>
                  <span>{c.category}</span>
                  <span className="month-bar" aria-hidden="true">
                    <i style={{ width: `${Math.round((c.amount / current.expenses) * 100)}%` }} />
                  </span>
                  <strong>{money(c.amount, currency)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small-copy muted">No expenses recorded this month.</p>
          )}
        </div>
      </div>
      <div className="month-trend">
        <h3>Last six months</h3>
        <table>
          <caption className="sr-only">Money in and money out for the last six months</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col"><span className="month-key in" aria-hidden="true" />In</th>
              <th scope="col"><span className="month-key out" aria-hidden="true" />Out</th>
              <th scope="col" className="number">Net cash flow</th>
            </tr>
          </thead>
          <tbody>
            {history.map((m) => (
              <tr key={m.month} className={m.month === month ? "selected" : ""}>
                <th scope="row">
                  <button type="button" className="table-link" aria-current={m.month === month ? "true" : undefined} onClick={() => setMonth(m.month)}>
                    {monthName(m.month, { month: "short" })}
                  </button>
                </th>
                <td>
                  <span className="month-bar in" aria-hidden="true"><i style={{ width: pct(m.income) }} /></span>
                  <span className="month-value">{money(m.income, currency)}</span>
                </td>
                <td>
                  <span className="month-bar out" aria-hidden="true"><i style={{ width: pct(m.expenses) }} /></span>
                  <span className="month-value">{money(m.expenses, currency)}</span>
                </td>
                <td className={"number" + (m.net < 0 ? " negative" : "")}>{money(m.net, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Income({ data, onView, action }) {
  const [picked, setMonth] = useState(data.today.slice(0, 7));
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(picked) ? picked : data.today.slice(0, 7);
  const [expenseForm, setExpenseForm] = useState(null);
  const rows = data.invoices.filter((i) => i.date.startsWith(month));
  const expenses = data.expenses.filter((e) => e.date.startsWith(month));
  const payments = data.payments.filter((p) => p.date.startsWith(month));
  const refunds = (data.refunds || []).filter(r => r.date.startsWith(month));
  const total = rows.filter((i) => !i.cancelled_at && i.booking_status !== "cancelled").reduce((n, i) => n + i.amount, 0);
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
        data.invoices.find((i) => i.id === p.invoice_id)?.client || p.deleted_invoice_client || "",
        p.amount,
        0,
        data.settings.currency,
      ]),
      ...refunds.map(r => ["Refund",r.invoice_id,r.date,r.reason || "Refund",0,r.amount,data.settings.currency]),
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
          value={picked}
          required
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        <div className="button-row">
          <Button type="button" secondary onClick={exportCSV}>
            <Download size={16} aria-hidden="true" /> Export CSV
          </Button>
          <Button type="button" onClick={fromTrigger(() => setExpenseForm({}))}>
            <Plus size={16} aria-hidden="true" /> Add expense
          </Button>
        </div>
      </div>
      <MonthSummary data={data} month={month} setMonth={setMonth} />
      {refunds.length>0 && <section className="panel padded desk">
        <h2>Refunds</h2>
        {refunds.map(r => <button key={r.id} className="desk-link" onClick={() => onView(r.invoice_id)}>
          {r.date} · {r.invoice_id} · {money(r.amount,data.settings.currency)}
        </button>)}
      </section>}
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
                  <ReceiptText size={18} aria-hidden="true" />
                </span>
                <div>
                  <strong>{e.description}</strong>
                  <span>
                    {e.category} · {dateLabel(e.date)}
                  </span>
                </div>
                <strong>{money(e.amount, data.settings.currency)}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={"Edit expense " + e.description}
                  onClick={fromTrigger(() => setExpenseForm(e))}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={"Delete expense " + e.description}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this expense? This will change cash flow and billed margin.",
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
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            icon={ReceiptText}
            title="No expenses this month"
            description="Record purchases and travel costs to include them in this month’s totals."
            action={
              <Button type="button" secondary onClick={fromTrigger(() => setExpenseForm({}))}>
                <Plus size={16} aria-hidden="true" /> Record an expense
              </Button>
            }
          />
        )}
      </section>
      <p className="income-explainer">
        Net cash flow is payments received minus refunds and recorded
        expenses. It includes PPN and is not profit. An initial deposit uses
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
            title="No invoices this month"
            description="Choose a different month to see invoices by issue date."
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
    <Modal title={initial.id ? "Edit expense" : "Add expense"} onClose={onClose}>
      <form
        className="expense-form"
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
            {expenseCategories.map(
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
          {busy ? "Saving…" : initial.id ? "Save changes" : "Record expense"}
          <Check size={17} aria-hidden="true" />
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
      title={initial.id ? "Edit service" : "Add service"}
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
          <Check size={17} aria-hidden="true" />
        </Button>
      </form>
    </Modal>
  );
}
function Availability({ data, action, onSettings }) {
  const [date, setDate] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="settings-grid">
      <section className="panel padded">
        <h2>Working hours</h2>
        <Button type="button" secondary onClick={onSettings}>
          Edit working days / hours <ArrowUpRight size={16} aria-hidden="true" />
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
          calendar.
        </p>
      </section>
      <section className="panel padded">
        <h2>Days off</h2>
        <p className="muted">
          Block a whole day for a break, a private event, or anything else.
          Existing appointments are not cancelled.
        </p>
        <form
          className="block-date-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              if (await action("/blocked-dates", { date }, "POST", "Day blocked"))
                setDate("");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field
            label="Block a date"
            type="date"
            min={data.today}
            value={date}
            disabled={busy}
            onChange={(e) => setDate(e.target.value)}
            required
          />
          <Button secondary type="submit" disabled={busy}>
            <Plus size={17} aria-hidden="true" /> {busy ? "Blocking…" : "Block day"}
          </Button>
        </form>
        <div className="blocked-list">
          {data.blockedDates.length ? (
            data.blockedDates.map((d) => (
              <div key={d}>
                <CalendarDays size={17} aria-hidden="true" />
                <span>
                  {dateLabel(d, { weekday: "short", year: "numeric" })}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-label={"Unblock " + d}
                  onClick={async () => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      await action("/blocked-dates/" + d, {}, "DELETE", "Day unblocked");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <X size={16} aria-hidden="true" />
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
function Settings({ values: v, currencyLocked, dirty, busy, onChange: change, onSave }) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) onSave();
      }}
    >
      <fieldset disabled={busy} className="settings-fields">
      <div className="settings-grid">
        <section className="panel padded">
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
            <h2>Time & money</h2>
            <div className="form-grid">
              <Field label="Currency">
                <select
                  value={v.currency}
                  onChange={(e) => change("currency", e.target.value)}
                  disabled={currencyLocked}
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
                placeholder={"Bank name\nAccount number\nAccount holder"}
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
            <h2>Working schedule</h2>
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
            <div className="field" id="working-days-label">
              <span>Working days</span>
            </div>
            <div className="weekday-picker" role="group" aria-labelledby="working-days-label">
              {days.map((d, i) => (
                <button
                  type="button"
                  className={
                    "filter " + (v.openDays.includes(i) ? "active" : "")
                  }
                  aria-pressed={v.openDays.includes(i)}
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
      </fieldset>
      <div className="settings-save">
        <div>
          <p role="status">{dirty ? "Unsaved changes" : ""}</p>
          <p>Saving updates your booking page immediately.</p>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save studio settings"}
          <Check size={17} aria-hidden="true" />
        </Button>
      </div>
    </form>
  );
}
