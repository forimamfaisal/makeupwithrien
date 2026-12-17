import React, { useLayoutEffect, useRef, useState } from "react";
import { Theme, defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";
import reset from "@astryxdesign/core/reset.css?inline";
import "@astryxdesign/core/astryx.css";
import { Calendar } from "@astryxdesign/core/Calendar";
import { dateLabel, timezoneLabel } from "./ui-shared.jsx";
import { offsetBookingTime, daySchedule } from "./studio-booking-time.js";
import { gsap } from "gsap";

const studioTheme = defineTheme({
  name: "studio",
  extends: neutralTheme,
  tokens: {
    "--font-family-body": "var(--font)",
    "--font-family-heading": "var(--font)",
    "--color-background-surface": "var(--studio-ground)",
    "--color-text-primary": "var(--text)",
    "--color-text-secondary": "var(--text-muted)",
    "--color-border": "var(--border)",
    "--color-accent": "var(--surface-subtle)",
    "--color-on-accent": "var(--accent)",
  },
});

export function StudioTheme({ children }) {
  // Unmount the global reset when navigating back to the public site.
  return <Theme theme={studioTheme} mode="light">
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
