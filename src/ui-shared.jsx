import React, { useState, useEffect, useLayoutEffect, useRef, useId } from "react";
import EditorialHeading from "./editorial-heading.jsx";
import { CalendarDays, X } from "./icons.jsx";
import { clientLocale, t } from "./i18n.jsx";
import { parseWholeMoney } from "./money.js";
import { DEFAULT_STUDIO_TIMEZONE } from "../shared/studio-time.js";

export async function api(path, body, method = "POST", signal) {
  const r = await fetch(
    "/api" + path,
    body === undefined
      ? { signal }
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  let data = {};
  try {
    data = await r.json();
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  if (!r.ok)
    throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
export const money = (value, currency = "IDR", locale = currency === "IDR" ? "id-ID" : "en-US") =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  })
    .format(value)
    .replace("IDR", "Rp");
export const dateLabel = (date, options = {}, locale = clientLocale) =>
  new Date(date + "T12:00:00").toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    ...options,
  });
export const indonesianDateLabel = (date) => date ? dateLabel(date, { year: "numeric" }, "id-ID") : "";
export const timezoneLabel = (timezone = DEFAULT_STUDIO_TIMEZONE) =>
  ({
    "Asia/Makassar": "WITA (Makassar)",
    "Asia/Jakarta": "WIB (Jakarta)",
    "Asia/Jayapura": "WIT (Jayapura)",
  })[timezone] || timezone.replaceAll("_", " ");
export const durationLabel = (n) =>
  clientLocale === "id-ID"
    ? `${Math.floor(n / 60) ? Math.floor(n / 60) + " jam " : ""}${n % 60 ? (n % 60) + " menit" : ""}`
    : n % 60
      ? `${Math.floor(n / 60) ? Math.floor(n / 60) + " hr " : ""}${n % 60} min`
      : `${n / 60} hr`;
export const whatsapp = (phone) => {
  const p = phone.replace(/[^0-9]/g, "");
  return p.startsWith("0") ? "62" + p.slice(1) : p;
};
export const validWhatsApp = (phone) => /^[1-9]\d{6,14}$/.test(whatsapp(phone || ""));
export const messageText = (template, values, translate = t) =>
  translate(template).replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
export function Logo({ name, variant = "wordmark", tone = "dark" }) {
  const businessName = name || "byriendiaa";
  const suppliedBrand = businessName.trim().toLowerCase().replace(/^@/, "") === "byriendiaa";
  const full = variant === "full";
  return (
    <span className={`logo logo-${variant}${suppliedBrand ? "" : " logo-custom"}`}>
      {suppliedBrand ? (
        <img
          className="logo-art"
          src={`/brand/${full ? "logo" : "wordmark"}-${tone}.svg`}
          alt={businessName}
          width={500}
          height={full ? 458 : 124}
          decoding="async"
        />
      ) : <span className="logo-name">{businessName}</span>}
    </span>
  );
}
export function Button({ children, secondary, className = "", type = "button", ...props }) {
  return (
    <button
      type={type}
      className={[secondary ? "button secondary" : "button", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
export function Field({ label, children, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children || <input {...props} />}
    </label>
  );
}
export function MoneyField({
  value,
  onChange,
  currency = "IDR",
  id: propId,
  "aria-describedby": propDescribedBy,
  "aria-invalid": propInvalid,
  ...props
}) {
  const inputRef = useRef(null);
  const generatedId = useId();
  const errorId = useId();
  const inputId = propId || generatedId;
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
  const describedBy =
    [propDescribedBy, entryError ? errorId : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className="money-field">
      <Field
        ref={inputRef}
        {...props}
        id={inputId}
        type="text"
        inputMode="numeric"
        aria-invalid={entryError ? "true" : propInvalid}
        aria-describedby={describedBy}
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
        <p id={errorId} className="error small-copy" role="alert">
          {entryError}
        </p>
      )}
    </div>
  );
}
export function Badge({ status }) {
  const labels = {
    pending: "Awaiting confirmation",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    paid: "Paid",
    partial: "Part paid",
    "part-paid": "Part paid",
    unpaid: "Unpaid",
    active: "Active",
    hidden: "Hidden",
    overdue: "Overdue",
  };
  return (
    <span className={"status " + (status === "part-paid" ? "partial" : status)}>
      {t(labels[status] || status)}
    </span>
  );
}
export function Empty({ icon: Icon = CalendarDays, title, description, action }) {
  return (
    <div className="empty">
      <Icon size={28} strokeWidth={1.3} aria-hidden="true" />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
export const fromTrigger = (open) => (event) => {
  event.currentTarget.focus({ preventScroll: true });
  open();
};

export const variantLabel = (service) => {
  const prefix = `${service.category} — `;
  return service.name.startsWith(prefix) ? service.name.slice(prefix.length) : service.name;
};

export function Modal({ children, footer, title, onClose, status, wide = false, pending = false, steadyBackdrop = false, editorialTitle = false }) {
  const dialog = useRef(null);
  const scrollArea = useRef(null);
  const heading = useRef(null);
  const headingId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      element.close();
      if (opener instanceof HTMLElement && opener !== document.body &&
          !opener.closest("dialog") && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
      if (document.activeElement === document.body) {
        document.querySelector("main h1[tabindex], main h2[tabindex]")?.focus({ preventScroll: true });
      }
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
    if (dialog.current) dialog.current.scrollTop = 0;
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [title]);
  const header = <div className="modal-head">
      <div>
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {editorialTitle ? <EditorialHeading text={title} /> : title}
        </h2>
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label={t("Close dialog")}
        onClick={onClose}
      >
        <X size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>;
  return (
    <dialog
      className={["modal", wide && "wide", footer && "has-footer", editorialTitle && "editorial-title"].filter(Boolean).join(" ")}
      ref={dialog}
      aria-labelledby={headingId}
      data-pending={pending ? "" : undefined}
      data-steady-backdrop={steadyBackdrop ? "" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {header}
      <div className="modal-scroll" ref={scrollArea}>
        {status !== undefined && <p className="sr-only" role="status">{status}</p>}
        {children}
      </div>
      {footer}
    </dialog>
  );
}
