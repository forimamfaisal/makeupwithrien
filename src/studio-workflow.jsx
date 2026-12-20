import React, { useLayoutEffect, useRef, useState } from "react";
import { Theme, defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";
import reset from "@astryxdesign/core/reset.css?inline";
import "@astryxdesign/core/astryx.css";
import { Calendar } from "@astryxdesign/core/Calendar";
import { dateLabel, timezoneLabel } from "./ui-shared.jsx";
import { offsetBookingTime, daySchedule } from "./studio-booking-time.js";
import { gsap } from "gsap";

const studioType = {
  "--font-family-body": "var(--font)",
  "--font-family-heading": "var(--font)",
  "--font-weight-semibold": "700",
  "--text-heading-1-size": "1.75rem",
  "--text-heading-1-weight": "700",
  "--text-heading-1-leading": "1.25",
  "--text-heading-2-size": "1.375rem",
  "--text-heading-2-weight": "700",
  "--text-heading-2-leading": "1.25",
  "--text-heading-3-size": "1.0625rem",
  "--text-heading-3-weight": "700",
  "--text-heading-3-leading": "1.35",
  "--text-large-size": "1.0625rem",
  "--text-large-weight": "500",
  "--text-large-leading": "1.4",
  "--text-body-weight": "400",
  "--text-body-leading": "1.6",
  "--text-label-size": ".875rem",
  "--text-label-weight": "500",
  "--text-label-leading": "1.4",
  "--text-supporting-size": ".8125rem",
  "--text-supporting-weight": "400",
  "--text-supporting-leading": "1.5",
};

function statusTokens(role, ink, tint) {
  return {
    [`--color-text-${role}`]: ink,
    [`--color-icon-${role}`]: ink,
    [`--color-border-${role}`]: ink,
    [`--color-${role}-muted`]: tint,
    [`--color-on-${role}-muted`]: ink,
  };
}

const studioTheme = defineTheme({
  name: "studio",
  extends: neutralTheme,
  adaptations: {
    rules: [{
      when: { pointer: "coarse", width: { below: "lg" } },
      // Keep Neutral's larger mobile body scale without restoring its font families.
      value: { tokens: studioType },
    }],
  },
  tokens: {
    ...studioType,
    "--rail-ink": "var(--ivory)",
    "--rail-ground": "#35202e",
    "--rail-mid": "#512b42",
    "--rail-end": "#704059",
    "--studio-night-bg": "#1d131b",
    "--studio-night-surface": "#2b1d27",
    "--studio-night-subtle": "#392835",
    "--studio-night-muted": "#dfc4cf",
    "--studio-night-border": "#58404f",
    "--studio-night-control": "#ba91a4",
    "--studio-night-accent": "#f5b9c7",
    "--studio-night-selection": "#573247",
    "--studio-night-success": "#a3e4b4",
    "--studio-night-success-bg": "#183b2a",
    "--studio-night-warning": "#ffdb97",
    "--studio-night-warning-bg": "#45311a",
    "--studio-night-error": "#ffb0bb",
    "--studio-night-error-bg": "#542632",
    "--studio-paper-muted": "#674456",
    "--studio-paper-bg": "#fffaf7",
    "--studio-paper-border": "#e7d9dd",
    "--studio-paper-subtle": "#f9efef",
    ...statusTokens("info", "var(--text)", "var(--surface-subtle)"),
    ...statusTokens("success", "var(--success)", "var(--success-bg)"),
    ...statusTokens("warning", "var(--warning)", "var(--warning-bg)"),
    ...statusTokens("error", "var(--error)", "var(--error-bg)"),
    "--color-background-body": "var(--studio-ground)",
    "--color-background-muted": "var(--surface-subtle)",
    "--color-neutral": "var(--surface)",
    "--color-overlay": "var(--overlay)",
    "--color-overlay-hover": "color-mix(in srgb, var(--text) 5%, transparent)",
    "--color-overlay-pressed": "color-mix(in srgb, var(--text) 10%, transparent)",
    "--color-border-control": "var(--control-border)",
    "--color-border-emphasized": "var(--control-border)",
    "--color-background-surface": "var(--studio-ground)",
    "--color-text-primary": "var(--text)",
    "--color-text-secondary": "var(--text-muted)",
    "--color-border": "var(--border)",
    "--color-accent": "var(--primary-action)",
    "--color-on-accent": "var(--primary-action-fg)",
    "--color-accent-muted": "var(--studio-selection-bg)",
    "--color-text-accent": "var(--accent)",
    "--color-text-disabled": "var(--text-muted)",
    "--color-icon-accent": "var(--accent)",
    "--color-icon-primary": "var(--text)",
    "--color-icon-secondary": "var(--text-muted)",
    "--color-icon-disabled": "var(--text-muted)",
    "--color-track": "var(--surface-subtle)",
    "--color-data-categorical-green": "var(--success)",
    "--color-data-neutral": "var(--control-border)",
    "--radius-element": "var(--radius-control)",
    "--radius-container": "var(--radius)",
    "--shadow-high": "var(--shadow)",
  },
});

export function StudioTheme({ children, dark }) {
  // Unmount the global reset when navigating back to the public site.
  return <Theme theme={studioTheme} mode={dark ? "dark" : "light"}>
    <style>{reset}</style>
    {children}
  </Theme>;
}

export function useStepFeedback(step) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(ref.current, { y: 5, opacity: 0.65, duration: 0.18, ease: "power2.out", clearProps: "transform,opacity" });
    });
    return () => media.revert();
  }, [step]);
  return ref;
}

const dayLabel = (date) => dateLabel(date, { year: "numeric" });

export function ScheduleCheck({ data, booking, date, start, end }) {
  const [browse, setBrowse] = useState(false);
  const [selected, setSelected] = useState(date);
  const { busy, conflicts } = daySchedule(data, booking.id, date, start, end);
  const originalEnd = offsetBookingTime(booking.time, booking.duration);
  const changed = date !== booking.date || start !== booking.time || end !== originalEnd;
  const valid = start && end && start < end;
  const otherDay = browse && selected !== date ? daySchedule(data, booking.id, selected) : null;
  const feedback = useStepFeedback(selected);
  return <section className="schedule-check" aria-label="Schedule check">
    <strong>Schedule · {timezoneLabel(data.settings.timezone)}</strong>
    <dl>
      <dt>Original</dt><dd>{dayLabel(booking.date)} · {booking.time}–{originalEnd}</dd>
      {changed && <><dt>Proposed</dt><dd>{dayLabel(date)} · {valid ? start + "–" + end : "Check times"}</dd></>}
    </dl>
    <section aria-live="polite">
      {valid && conflicts.length > 0 && <p className="error">Conflict: {conflicts.join("; ")}</p>}
      {valid && changed && !conflicts.length && <p>No overlap shown. Studio checks again when you save.</p>}
    </section>
    <details onToggle={(e) => setBrowse(e.currentTarget.open)}>
      <summary>Check busy times · {busy.length} on {dayLabel(date)}</summary>
      {browse && <>
        <p>Browse only. Selecting a day won’t change the booking.</p>
        <Calendar value={selected} onChange={setSelected} weekStartsOn="mon" />
        <section ref={feedback} aria-live="polite">
          <strong>{dayLabel(selected)} · {data.settings.bufferMinutes} min buffer</strong>
          {otherDay?.conflicts.map((reason) => <p key={reason}>{reason}</p>)}
          {(otherDay?.busy ?? busy).length === 0 && <p>No other busy times shown.</p>}
          {(otherDay?.busy ?? busy).map((slot, index) =>
            <p key={index}>{slot.start}–{slot.end} · {slot.name}</p>)}
        </section>
      </>}
    </details>
  </section>;
}
