import React, { useEffect, useRef, useState } from "react";
import { Button, Field, Modal } from "./ui-shared.jsx";
import { valueOf } from "./studio-records.js";

const appearances = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Black Cherry"],
];

export function StudioSearch({ data, commands, sections, close, alerts, mode, page }) {
  const [query, search] = useState("");
  const field = useRef(null);
  const results = useRef(null);
  const inbox = mode === "alerts";
  const quick = mode === "quick";
  const actions = [
    { text:"Smart Paste", match:"WhatsApp import", run:commands.paste },
    { text:"Add booking", run:commands.newBooking, disabled:!data.services.some(s => s.active) },
    { text:"Create invoice", run:commands.invoice },
    { text:"Record expense", run:() => commands.expense({}) },
    ...(data.tools ? [{ text:"Personalise Today", run:commands.options }] : []),
  ];
  const quickActions = {
    Invoices:"Create invoice", Income:"Record expense", Kit:"Record expense", Insights:"Record expense",
    Today:"Add booking", Calendar:"Add booking", Clients:"Add booking", Bookings:"Add booking",
  };
  if (quick) actions.sort((a,b) => Number(b.text === quickActions[page]) - Number(a.text === quickActions[page]));
  const rows = inbox ? alerts : quick ? actions : [
    ...actions,
    ...appearances.map(([mode, label]) => ({
      text:`Appearance: ${label}`, match:`${mode} mode theme`, run:() => commands.chooseAppearance(mode),
    })),
    ...sections.map(([,name]) => ({ text:name, page:name })),
    ...(query.trim() ? [
      ...valueOf(data,"clients").map(c => ({ text:`Profile: ${c.name} · ${c.phone}`, match:c.email, client:c.id })),
      ...data.bookings.map(b => ({ text:`${b.name} · ${b.date} ${b.time} · ${b.status}`, match:`${b.id} ${b.email} ${b.phone} ${b.service_name}`, booking:b.id })),
      ...data.invoices.map(i => ({ text:`${i.id} · ${i.client}`, match:i.description, invoice:i.id })),
    ] : []),
  ].filter(row => `${row.text} ${row.match ?? ""}`.toLowerCase().includes(query.toLowerCase().trim()));
  useEffect(() => {
    const id = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  function run(row) {
    close();
    if (row.run) row.run();
    else if (row.invoice) commands.viewInvoice(row.invoice);
    else if (row.booking) commands.booking(row.booking);
    else if (row.client) commands.client(row.client);
    else commands.page(row.page);
  }
  return <Modal title={inbox ? "Notifications" : quick ? "Quick actions" : "Search Studio"} onClose={close}>
    <section className={inbox ? "studio-inbox" : "studio-search"} onKeyDown={e => {
      if (e.target.tagName === "SELECT") return;
      const options = [...results.current.querySelectorAll("button:not(:disabled)")];
      if (e.key === "Enter" && e.target === field.current) options[0]?.click();
      if (["ArrowDown","ArrowUp"].includes(e.key)) {
        e.preventDefault();
        const index = options.indexOf(e.target);
        if (index === 0 && e.key === "ArrowUp") field.current?.focus();
        else options[index + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
      }
    }}>
      {!inbox && !quick && <Field label="Find an action, client, booking or invoice">
        <input type="search" ref={field} value={query} onChange={e => search(e.target.value)} />
      </Field>}
      <nav ref={results} aria-label={inbox ? "Items to review" : "Studio results"}>
        {!rows.length && <p role="status">{inbox ? "Nothing needs review." : "No results. Try another name or reference."}</p>}
        {rows.map((row,index) => <button className="desk-link" key={index} disabled={row.disabled} onClick={() => run(row)}>{row.text}</button>)}
      </nav>
      {quick && <Field label="Appearance">
        <select value={commands.appearance} onChange={e => commands.chooseAppearance(e.target.value)}>
          {appearances.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
        </select>
      </Field>}
      {inbox && <Button secondary onClick={() => run({ page:"App & reminders" })}>Reminder settings</Button>}
    </section>
  </Modal>;
}
