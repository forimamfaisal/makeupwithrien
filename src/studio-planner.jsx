import React, { useState } from "react";
import { Stack } from "@astryxdesign/core/Stack";
import { Button, Field, Modal, dateLabel, money, validWhatsApp, whatsapp } from "./ui-shared.jsx";
import { addDays } from "../shared/studio-time.js";
import { bookingPayment, shiftMonth } from "../shared/money-alerts.js";
import { daySchedule } from "./studio-booking-time.js";
import { dayPlan, defaults, earned, insights, linkedProfile, mins, planner, sum, upcoming, valueOf } from "./studio-records.js";
import { CheckOption, useDocument } from "./studio-collection.jsx";
import { ChevronLeft, ChevronRight, MapPin, MessageCircle } from "./icons.jsx";

function clock(n) {
  const within = (n + 1440) % 1440;
  const time = [Math.floor(within / 60), within % 60].map(v => String(v).padStart(2, "0")).join(":");
  return time + (n < 0 ? " previous day" : n >= 1440 ? " next day" : "");
}

export function Briefing({ data, commands, alerts }) {
  const { today, now, bookings, settings } = data;
  const prefs = planner(data);
  const show = key => !prefs.hidden.includes(key);
  const jobs = bookings.filter(b => earned(b) && b.date === today);
  const next = bookings.find(b => b.status === "confirmed" && upcoming(data,b));
  const tomorrow = bookings.filter(b => b.status === "confirmed" && b.date === addDays(today,1));
  const received = sum(data.payments.filter(p => p.date === today));
  const byBooking = new Map(data.invoices.filter(i => !i.cancelled_at).map(i => [i.booking_id,i]));
  const due = sum(jobs.filter(b => !b.deletedInvoice), b => Math.max(0,bookingPayment(b,byBooking.get(b.id)).balance));
  const hour = Number(now?.slice(0,2));
  const minutes = next && mins(next.time) - mins(now);
  const packing = valueOf(data,"kit").filter(i => i.packing && !i.packed);
  const profile = next && linkedProfile(data,next);
  if (!data.tools) return null;
  return <section className="briefing" aria-label="Daily briefing">
    <header className="desk-row">
      <h2>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}{prefs.greeting && `, ${prefs.greeting}`}.</h2>
      <button className="text-button" onClick={commands.notifications}>{alerts.length ? `${alerts.length} to review` : "No alerts"}</button>
    </header>
    <p>{jobs.length ? `${jobs.length} confirmed or completed today` : "No confirmed appointments today."}
      {show("money") && ` · ${money(received, settings.currency)} received today${jobs.length ? ` · ${money(due, settings.currency)} remaining on today's jobs` : ""}`}</p>
    {alerts.filter(item => item.priority).map(item => <button className="desk-link" key={item.booking}
      onClick={() => commands.booking(item.booking)}>{item.text}</button>)}
    {show("next") && next && <button className="desk-link" onClick={() => commands.booking(next.id)}>
      <strong>Next: {next.name} · {next.date === today ? `in ${Math.floor(minutes / 60)}h ${minutes % 60}m` : dateLabel(next.date)} · {next.time}</strong>
      <small>{next.service_name} · {next.address || next.maps_url || "Location not provided"}</small>
      <small>Prepare {clock(mins(next.time)-prefs.travel-prefs.preparation)} · Leave {clock(mins(next.time)-prefs.travel)}
        {next.ready_by && ` · Ready by ${next.ready_by}`}{profile?.preferences && ` · ${profile.preferences}`}</small>
    </button>}
    {show("tomorrow") && (tomorrow.length > 0 || packing.length > 0) && <details>
      <summary>Tomorrow: {tomorrow.length} appointments · {packing.length} items to pack</summary>
      {tomorrow.map(b => <button key={b.id} className="desk-link" onClick={() => commands.booking(b.id)}>
        {b.time} · {b.name} · {linkedProfile(data,b)?.preferences || b.service_name}
      </button>)}
      <button className="text-button" onClick={() => commands.page("Kit")}>{packing.map(i => i.name).join(", ") || "Review packing list"}</button>
    </details>}
    {show("actions") && <footer className="desk-row">
      <button className="text-button" onClick={commands.invoice}>Create invoice</button>
      <button className="text-button" onClick={() => commands.expense({})}>Record expense</button>
      <button className="text-button" onClick={() => commands.page("Messages")}>Prepare message</button>
    </footer>}
  </section>;
}

export function PlannerOptions({ data, action, onClose }) {
  const doc = useDocument(data, action, "planner", defaults);
  const [prefs, set] = useState(doc.value);
  const [revision] = useState(doc.revision);
  return <Modal title="Personalise Today" onClose={onClose}>
    <form className="desk-form" onSubmit={async e => {
      e.preventDefault();
      if (await doc.save(prefs,revision)) onClose();
    }}>
      <Field label="Greeting name" maxLength={60} value={prefs.greeting} onChange={e => set({ ...prefs, greeting:e.target.value })} />
      {["preparation","travel"].map(key => <Field key={key} type="number" min="0" max={key === "travel" ? 720 : 360} required
        label={key === "travel" ? "Travel time (minutes)" : "Preparation time (minutes)"} value={prefs[key]}
        onChange={e => set({ ...prefs, [key]:e.target.value === "" ? "" : Number(e.target.value) })} />)}
      <p>Planning estimates flag tight gaps. Availability still uses the booking buffer in Settings.</p>
      {Object.entries({ next:"Next appointment", money:"Daily earnings", tomorrow:"Tomorrow's preparation", actions:"Quick actions" })
        .map(([key,label]) => <CheckOption key={key} checked={!prefs.hidden.includes(key)}
          onChange={on => set({ ...prefs, hidden:on ? prefs.hidden.filter(id => id !== key) : [...prefs.hidden,key] })}>{label}</CheckOption>)}
      {doc.error && <p role="alert">{doc.error}</p>}
      <Button type="submit" disabled={doc.saving}>Save dashboard</Button>
    </form>
  </Modal>;
}

function Move({ data, action, booking:b, target, onClose }) {
  const [date, setDate] = useState(target);
  const [time, setTime] = useState(b.time);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const ready = time && b.ready_by && mins(time) + mins(b.ready_by) - mins(b.time);
  const end = time && clock(mins(time) + b.duration);
  const conflicts = date && time ? daySchedule(data,b.id,date,time,end).conflicts : [];
  return <Modal title="Move appointment" onClose={onClose}>
    <form className="desk-form" onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      const ok = await action(`/studio/bookings/${b.id}/move`, { date,time,fromDate:b.date,fromTime:b.time,confirmed:true },
        "POST","Appointment moved",report);
      setBusy(false);
      if (ok) onClose();
    }}>
      <h3>{b.name} · {b.service_name}</h3>
      <p>From {b.date} at {b.time} · {data.settings.timezone}</p>
      <Field label="New date" type="date" min={data.today} required value={date} onChange={e => setDate(e.target.value)} />
      <Field label="New start" type="time" required value={time} onChange={e => setTime(e.target.value)} />
      <p>Ends {end}{ready ? ` · Ready by ${clock(ready)}` : ""}. The invoice deadline may move earlier. Notify the client yourself.</p>
      {conflicts.length > 0 && <p role="alert">Unavailable: {conflicts.join(", ")}</p>}
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={busy || !!conflicts.length || (b.date === date && b.time === time)}>Confirm move</Button>
    </form>
  </Modal>;
}

export function CalendarViews({ children, data, action, openBooking }) {
  const [mode, setMode] = useState("Month");
  const [day, setDay] = useState(data.today);
  const [move, setMove] = useState(null);
  const size = mode === "Day" ? 1 : 7;
  const movable = b => b && !b.changeRequest && ["pending","confirmed"].includes(b.status) && upcoming(data,b);
  return <>
    <header className="desk-row plan-bar">
      <nav aria-label="Calendar view" className="desk-tabs">
        {["Day","Week","Month"].map(label => <button key={label} aria-pressed={mode === label} onClick={() => setMode(label)}>{label}</button>)}
      </nav>
      {mode !== "Month" && <nav className="desk-row">
        <button className="icon-button" aria-label="Previous period" onClick={() => setDay(addDays(day,-size))}><ChevronLeft /></button>
        <input aria-label="First date" type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} />
        <button className="icon-button" aria-label="Next period" onClick={() => setDay(addDays(day,size))}><ChevronRight /></button>
      </nav>}
    </header>
    {mode === "Month" ? children : <section className="panel padded desk">
      <p>Times in {data.settings.timezone}. Use Move or drag an upcoming appointment to another day. Changes need confirmation.</p>
      <section className={`timeline ${size === 7 ? "week" : ""}`}>
        {Array.from({ length:size }, (_,i) => {
          const date = addDays(day,i);
          const slots = dayPlan(data,date);
          const closed = data.blockedDates.includes(date) || !data.settings.openDays.includes(new Date(date+"T12:00Z").getUTCDay());
          return <article key={date} onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault();
            const b = data.bookings.find(row => row.id === e.dataTransfer.getData("application/x-booking"));
            if (movable(b)) setMove({ booking:b,target:date });
          }}>
            <h3>{dateLabel(date,{ weekday:"short" })}</h3>
            {closed && <small>Closed</small>}
            {!closed && !slots.length && <small>No appointments</small>}
            {slots.map(({ booking:b,start,end,prep,leave,name,short },index) =>
              <section className="time-slot" key={b?.id ?? index} draggable={!!movable(b)}
                onDragStart={e => b && e.dataTransfer.setData("application/x-booking",b.id)} data-status={b?.status}>
                {b && <small>Prepare {clock(prep)} · Leave {clock(leave)}</small>}
                {short && <strong className="tight">Not enough time between jobs</strong>}
                <strong>{start} to {clock(end)}</strong>
                {b ? <>
                  <button className="desk-link" onClick={() => openBooking(b.id)}>{b.name} · {b.status}<small>{b.service_name}</small></button>
                  <footer className="desk-row">
                    {movable(b) && <button className="text-button" onClick={() => setMove({ booking:b,target:date })}>Move</button>}
                    {(b.maps_url || b.address) && <a className="icon-button" aria-label={`Directions for ${b.name}`} href={b.maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`} target="_blank" rel="noreferrer"><MapPin size={18} /></a>}
                    {validWhatsApp(b.phone) && <a className="icon-button" aria-label={`Contact ${b.name}`} href={`https://wa.me/${whatsapp(b.phone)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /></a>}
                  </footer>
                </> : <p>{name}</p>}
              </section>)}
          </article>;
        })}
      </section>
      {move && <Move {...move} data={data} action={action} onClose={() => setMove(null)} />}
    </section>}
  </>;
}

export function Insights({ data }) {
  const month = data.today.slice(0,7);
  const [from,start] = useState(shiftMonth(month,-2)+"-01");
  const [to,end] = useState(addDays(shiftMonth(month,3)+"-01",-1));
  const metrics = insights(data,from,to);
  const cash = n => money(n,data.settings.currency);
  const pct = (n,d) => d ? `${Math.round(n * 100 / d)}% (${n}/${d})` : "No records";
  const max = Math.max(1,...metrics.months.flatMap(([,m]) => [m.received,m.spent]));
  return <section className="panel padded desk">
    <header className="desk-row">
      <Field label="From" type="date" value={from} onChange={e => start(e.target.value)} />
      <Field label="Through" type="date" value={to} onChange={e => end(e.target.value)} />
      <Button secondary onClick={() => { start(month+"-01"); end(addDays(shiftMonth(month,1)+"-01",-1)); }}>This month</Button>
    </header>
    {!from || !to || from > to ? <p role="alert">Choose a start date before or on the end date.</p> :
      <section className="insight-grid">
        <Stack gap={4}>
          <h2>Money in and out</h2>
          <p>Received {cash(metrics.income)} · Refunded {cash(metrics.refunded)} · Net cash flow {cash(metrics.net)}</p>
          {!metrics.months.length && <p>No payments or expenses in this period.</p>}
          {metrics.months.map(([label,totals]) => <article key={label} className="month-pair">
            <h3>{dateLabel(label+"-01",{ month:"long",year:"numeric",day:undefined })}</h3>
            {["received","spent"].map(key => <p key={key}>{key} · {cash(totals[key])}
              <i aria-hidden="true" style={{ width:`${totals[key] / max * 100}%` }} /></p>)}
          </article>)}
          <p>Cash flow includes PPN and deducts expenses and refunds by transaction date. It is not profit.</p>
          <h3>Issued invoices</h3>
          <dl className="desk-facts">
            <dt>Personal incl. transport</dt><dd>{cash(metrics.personal)}</dd>
            <dt>Brand fees before tax</dt><dd>{cash(metrics.brand)}</dd>
            <dt>PPN billed</dt><dd>{cash(metrics.ppn)}</dd>
            <dt>PPh 21 deduction</dt><dd>{cash(metrics.pph)}</dd>
            <dt>Other deductions</dt><dd>{cash(metrics.other)}</dd>
            <dt>Billed margin before income tax</dt><dd>{cash(metrics.billedMargin)}</dd>
          </dl>
          <p>Margin uses active invoices issued in this period, including unpaid balances, less other deductions and recorded expenses. It excludes PPN, PPh 21 and refunds. Review refunds separately in cash flow.</p>
        </Stack>
        <Stack gap={4}>
          <h2>Bookings & balances</h2>
          <dl className="desk-facts">
            <dt>Converted requests</dt><dd>{pct(metrics.jobs,metrics.requests)}</dd>
            <dt>Average booking</dt><dd>{cash(metrics.average)}</dd>
            <dt>Returning clients</dt><dd>{pct(metrics.returning,metrics.clients)}</dd>
            <dt>Outstanding on invoices issued in this period</dt><dd>{cash(metrics.outstanding)}</dd>
            <dt>Remaining on upcoming bookings</dt><dd>{cash(metrics.forecast)}</dd>
          </dl>
          <p>Conversion counts confirmed and completed bookings by appointment date, including manual entries. Returning clients have at least two verified bookings by the end date.</p>
          <p>Upcoming bookings include only confirmed appointments in this period and exclude unquoted travel fees. Don’t add the two balances: the same payment can appear in both.</p>
          <h3>All open balances today</h3>
          {["Not overdue","1–30 days overdue","31–60 days overdue","Over 60 days overdue"].map((label,index) =>
            <p className="desk-row" key={label}>{label}<strong>{cash(metrics.aging[index])}</strong></p>)}
          <h3>Packages by bookings</h3>
          {metrics.packages.length ? metrics.packages.map(([name,count]) => <p className="desk-row" key={name}>{name}<strong>{count}</strong></p>) : <p>No confirmed or completed bookings.</p>}
        </Stack>
      </section>}
  </section>;
}
