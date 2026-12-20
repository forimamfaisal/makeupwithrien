import React, { useState } from "react";
import { Stack } from "@astryxdesign/core/Stack";
import { Badge, Button, Field, Modal, dateLabel, money, validWhatsApp, whatsapp } from "./ui-shared.jsx";
import { MessageCircle, Plus } from "./icons.jsx";
import { activeInvoice, earned, expiresSoon, matchingContact, messageIssue, stockNeeded, sum, templates, valueOf } from "./studio-records.js";
import { depositMinimum } from "../shared/money-alerts.js";

const PhotoPicker = React.lazy(() => import("./studio-photos.jsx").then(module => ({ default:module.PhotoPicker })));

export function useDocument(data, action, name, fallback) {
  const [error, report] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = data.tools?.[name]?.revision ?? 0;
  async function save(value, base = revision) {
    if (saving) return false;
    report("");
    setSaving(true);
    try {
      return await action(`/studio/tools/${name}`, { revision: base, value }, "PUT", "Saved", report);
    } finally {
      setSaving(false);
    }
  }
  return { value: valueOf(data, name, fallback), revision, save, saving, error, report };
}

function includes(row, query) {
  return [row.name, row.phone, row.email, row.id].some(v => v?.toLowerCase().includes(query.trim().toLowerCase()));
}

function RecordEditor({ doc, initial, title, onClose, children }) {
  const [draft, setDraft] = useState(initial);
  const [base] = useState(doc.revision);
  const [removing, remove] = useState(false);
  const saved = doc.value.some(item => item.id === draft.id);
  const change = patch => setDraft(old => ({ ...old, ...patch }));
  async function submit(event) {
    event.preventDefault();
    const next = doc.value.filter(item => item.id !== draft.id);
    if (!removing) next.push(draft);
    if (await doc.save(next, base)) onClose();
  }
  return <Modal title={title} onClose={onClose}>
    <form className="desk-form" onSubmit={submit}>
      {removing ? <p>Remove {draft.name}? This cannot be undone. Existing bookings, photos and financial records stay separate.</p> :
        children(draft, change)}
      {doc.error && <p className="error" role="alert">{doc.error}</p>}
      <footer className="desk-row">
        <Button type="submit" disabled={doc.saving}>{removing ? "Confirm removal" : "Save changes"}</Button>
        {saved && <Button secondary disabled={doc.saving} onClick={() => remove(!removing)}>{removing ? "Keep record" : "Remove"}</Button>}
      </footer>
    </form>
  </Modal>;
}

function Details({ item, change, fields }) {
  return fields.map(([key, label, type = "text", max = 150]) => {
    const props = { value: item[key] ?? "", required: key === "name" || type === "number",
      onChange: e => change({ [key]: type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value }) };
    return type === "textarea" ?
      <Field key={key} label={label}><textarea rows={3} maxLength={max} {...props} /></Field> :
      <Field key={key} label={label} type={type} maxLength={max} min={type === "number" ? 0 : undefined} {...props} />;
  });
}

export function CheckOption({ checked, onChange, children, disabled }) {
  return <label className="desk-check"><input type="checkbox" disabled={disabled} checked={checked} onChange={e => onChange(e.target.checked)} />{children}</label>;
}

export function PreparationGuides({ data, action }) {
  const doc = useDocument(data,action,"guides");
  const [id, choose] = useState(String(data.services[0]?.id ?? ""));
  const [revision, setRevision] = useState(doc.revision);
  if (!data.services.length) return null;
  async function save(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const next = doc.value.filter(g => g.id !== id);
    const idText = fields.get("idText").trim(), enText = fields.get("enText").trim();
    if (idText || enText) next.push({id,idText,enText});
    const saved = await doc.save(next,revision);
    if (saved) setRevision(saved.revision);
  }
  const current = doc.value.find(g => g.id === id);
  return <details className="panel padded desk">
    <summary>Client preparation guides</summary>
    <p>Shown on confirmed invoice links for this package. Leave both languages blank to remove a guide.</p>
    <Field label="Package for guide"><select value={id} onChange={e => { choose(e.target.value); setRevision(doc.revision); }}>
      {data.services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select></Field>
    <form className="desk-form" key={id} onSubmit={save}>
      <Field label="Bahasa Indonesia"><textarea name="idText" maxLength={2000} rows={4} defaultValue={current?.idText} /></Field>
      <Field label="English"><textarea name="enText" maxLength={2000} rows={4} defaultValue={current?.enText} /></Field>
      {doc.error && <p role="alert">{doc.error}</p>}
      <Button type="submit" disabled={doc.saving}>Save guide</Button>
    </form>
  </details>;
}

export function BrandBook({ data, action, openInvoice }) {
  const brands = useDocument(data, action, "brands");
  const issuer = useDocument(data, action, "issuer");
  const [editing, edit] = useState(null);
  const [query, search] = useState("");
  const business = issuer.value[0] ?? { id:"studio",name:data.settings.businessName,phone:data.settings.phone,email:data.settings.email };
  const own = editing?.id === "studio";
  return <section className="panel padded desk">
    <header className="desk-row"><h2>Billing profile</h2>
      <Button secondary onClick={() => edit(business)}>Edit business profile</Button>
    </header>
    <p>{business.name} · New collaboration invoices use these details. Bank details come from Settings.</p>
    <header className="desk-row">
      <Field label="Find a brand or agency" type="search" value={query} onChange={e => search(e.target.value)} />
      <Button onClick={() => edit({ id:crypto.randomUUID(),name:"" })}><Plus size={17} />New brand</Button>
    </header>
    {!brands.value.length && <p>Save a billing profile to reuse it on your next collaboration.</p>}
    {brands.value.filter(c => includes(c,query) || c.brand.toLowerCase().includes(query.toLowerCase())).map(c => {
      const bills = data.invoices.filter(i => i.collaboration?.brandId === c.id);
      return <article className="desk-line" key={c.id}>
        <header className="desk-row"><h3>{c.name}</h3><Button secondary onClick={() => edit(c)}>Edit profile</Button></header>
        <p>{[c.brand,c.finance,c.email].filter(Boolean).join(" · ")}</p>
        <details><summary>{bills.length} invoices · {money(sum(bills.filter(activeInvoice),i => i.amount-i.paid),data.settings.currency)} outstanding</summary>
          {bills.map(i => <button key={i.id} className="desk-link" onClick={() => openInvoice(i.id)}>
            {i.date} · {i.collaboration.campaign || i.id} · {money(i.amount,data.settings.currency)}
          </button>)}
        </details>
      </article>;
    })}
    {editing && <RecordEditor doc={own ? issuer : brands} initial={editing} title={own ? "Business profile" : "Brand profile"} onClose={() => edit(null)}>
      {(item,change) => <>
        <Details item={item} change={change} fields={[
          ["name","Legal name","text",100], ["address","Registered address","textarea",300], ["npwp","NPWP","text",24],
          ["phone","Phone","tel",40], ["email",own ? "Business email" : "Finance email","email",200],
          ...(own ? [["signer","Signatory","text",100],["role","Role","text",80],["city","City","text",80]] :
            [["brand","Brand","text",100],["contact","Marketing contact","text",100],["finance","Finance contact","text",100],
              ["paymentTerms","Payment terms","textarea",600]]),
        ]} />
        <p className="field-hint">Only enter details you have permission to store and use for billing.</p>
      </>}
    </RecordEditor>}
  </section>;
}

export function ClientBook({ data, action, load, openBooking, focusClient }) {
  const doc = useDocument(data, action, "clients");
  const [edit, setEdit] = useState(null);
  const [query, setQuery] = useState("");
  const [selected, select] = useState(focusClient);
  const links = new Set(doc.value.flatMap(c => c.bookings));
  const unlinked = data.bookings.filter(b => !links.has(b.id));
  const client = doc.value.find(c => c.id === selected);
  const history = client ? data.bookings.filter(b => client.bookings.includes(b.id)) : [];
  const invoices = client ? data.invoices.filter(i => client.bookings.includes(i.booking_id) && activeInvoice(i)) : [];
  const format = amount => money(amount, data.settings.currency);
  const create = b => setEdit({ id: crypto.randomUUID(), name: b?.name ?? "", phone: b?.phone ?? "", email: b?.email ?? "",
    bookings: b ? [b.id] : [], consent: false, references: [] });
  const matches = c => unlinked.filter(b => matchingContact(c, b));
  return <section className="panel padded desk">
    <header className="desk-row">
      <Field label="Find a client" type="search" placeholder="Name, phone or email" value={query} onChange={e => setQuery(e.target.value)} />
      <Button onClick={() => create()}><Plus size={17} />New profile</Button>
    </header>
    <section className="book-columns">
      <nav aria-label="Client profiles">
        <h2>Profiles</h2>
        {!doc.value.length && <p>Start with a booking or create a new profile.</p>}
        {doc.value.filter(c => includes(c, query)).map(c =>
          <button className="desk-link" key={c.id} aria-current={selected === c.id} onClick={() => select(c.id)}>
            <strong>{c.name}</strong><small>{c.phone || c.email}</small>
            {matches(c).length > 0 && <small>Review {matches(c).length} possible matches</small>}
          </button>)}
        <h2>Unlinked bookings</h2>
        <p>Matching numbers or emails suggest a link. Verify the person before linking.</p>
        {unlinked.filter(b => includes(b, query)).map(b => {
          const candidates = doc.value.filter(c => matchingContact(c, b));
          return <article key={b.id} className="desk-line">
            <strong>{b.name}</strong><small>{b.phone} · {dateLabel(b.date)}</small>
            {candidates.map(c => <button className="text-button" key={c.id} onClick={() => setEdit(c)}>Review match: {c.name}</button>)}
            <button className="text-button" onClick={() => create(b)}>Create from booking</button>
          </article>;
        })}
      </nav>
      {client && includes(client,query) ? <article className="client-detail">
        <header className="desk-row"><h2>{client.name}</h2><Button secondary onClick={() => setEdit(client)}>Edit & link bookings</Button></header>
        <p>{client.phone} {client.email}</p>
        {history.filter(earned).length > 1 && <strong>Returning client</strong>}
        <dl className="desk-facts">
          <dt>Paid on linked invoices</dt><dd>{format(sum(invoices, i => i.paid))}</dd>
          <dt>Outstanding</dt><dd>{format(sum(invoices, i => i.amount - i.paid))}</dd>
          <dt>Foundation</dt><dd>{client.shade || "Not recorded"}</dd>
          <dt>Preferences</dt><dd>{client.preferences || "Not recorded"}</dd>
          {client.consent && <><dt>Sensitivities</dt><dd>{client.sensitivities || "Not recorded"}</dd></>}
          <dt>Private notes</dt><dd>{client.notes || "None"}</dd>
        </dl>
        {client.references.map(id => <img key={id} className="reference-photo" src={`/api/studio/photos/${id}`} alt={`Makeup reference for ${client.name}`} />)}
        <h3>Appointment history</h3>
        {history.map(b => <button key={b.id} className="desk-link" onClick={() => openBooking(b.id)}>
          {b.date} · {b.service_name} <Badge status={b.status} /><small>{b.address || b.maps_url}</small>
        </button>)}
      </article> : <p>Choose a profile to see appointment history, previous locations and payment totals.</p>}
    </section>
    {edit && <RecordEditor doc={doc} initial={edit} title="Client profile" onClose={() => { select(edit.id); setEdit(null); doc.report(""); }}>
      {(c, change) => <>
        <Details item={c} change={change} fields={[["name","Client name"],["phone","WhatsApp","tel",40],["email","Email","email",254],
          ["shade","Foundation shade"],["preferences","Makeup and product preferences","textarea",1500],["notes","Private notes","textarea",3000]]} />
        <CheckOption checked={c.consent} onChange={consent => change(consent ? { consent } : { consent, sensitivities: "", references: [] })}>
          Client agrees to store sensitivities and private photos
        </CheckOption>
        {c.consent ? <>
          <Details item={c} change={change} fields={[["sensitivities","Sensitivities or allergies","textarea",1000]]} />
          <React.Suspense fallback={<p role="status">Loading photos...</p>}>
            <PhotoPicker purpose="reference" data={data} load={load} selected={c.references}
              onChange={id => change({ references: c.references.includes(id) ? c.references.filter(x => x !== id) : [...c.references, id] })} />
          </React.Suspense>
        </> : <p>Saving without consent clears sensitivities and unlinks photos. Delete unused originals in Portfolio.</p>}
        <fieldset><legend>Verified bookings</legend>
          {data.bookings.filter(b => c.bookings.includes(b.id) || !links.has(b.id) || edit.bookings.includes(b.id))
            .sort((a, b) => Number(!!matchingContact(c,b)) - Number(!!matchingContact(c,a))).map(b =>
              <CheckOption key={b.id} checked={c.bookings.includes(b.id)}
                onChange={checked => change({ bookings: checked ? [...c.bookings,b.id] : c.bookings.filter(x => x !== b.id) })}>
                {b.name} · {b.phone} · {b.date} {b.time} {matchingContact(c,b) ? "(contact matches)" : ""}
              </CheckOption>)}
        </fieldset>
      </>}
    </RecordEditor>}
  </section>;
}

export function Kit({ data, action, expense }) {
  const doc = useDocument(data, action, "kit");
  const [edit, setEdit] = useState(null);
  const [pending, setPending] = useState(null);
  const [view, setView] = useState("Inventory");
  const visible = doc.value.filter(item => view === "Shopping" ? stockNeeded(item) : view === "Packing" ? item.packing :
    view === "Expiry" ? expiresSoon(item, data.today) : true);
  async function pack(item, packed) {
    setPending({ id:item.id, packed });
    try {
      await doc.save(doc.value.map(i => i.id === item.id ? { ...i, packed } : i));
    } finally { setPending(null); }
  }
  return <section className="panel padded desk">
    <header className="desk-row">
      <nav aria-label="Kit view" className="desk-tabs">
        {["Inventory","Shopping","Expiry","Packing"].map(name => <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>{name}</button>)}
      </nav>
      <Button onClick={() => setEdit({ id: crypto.randomUUID(), name:"", quantity:1, minimum:0, price:0, shopping:false, packed:false, packing:true })}><Plus size={16} />Add product</Button>
    </header>
    <p>{view === "Packing" ? "Reusable checklist. Reset before packing for another job." : view === "Shopping" ?
      "Items on your list or at or below minimum stock." : view === "Expiry" ? "Expired or due within 30 days." : "Saving stock does not record an expense. Use Record purchase when you pay."}</p>
    {view === "Packing" && <Button secondary disabled={doc.saving} onClick={() => doc.save(doc.value.map(i => ({ ...i, packed:false })))}>Reset packing list</Button>}
    {!edit && doc.error && <p role="alert">{doc.error}</p>}
    {!visible.length && <p>No items on this list.</p>}
    {visible.map(item => <article key={item.id} className="desk-line desk-row">
      <Stack gap={1}>
        {view === "Packing" ? <CheckOption disabled={doc.saving} checked={pending?.id === item.id ? pending.packed : item.packed}
          onChange={packed => pack(item,packed)}>{item.name}</CheckOption> : <strong>{item.name}</strong>}
        <small>{item.quantity} in stock · {money(item.price, data.settings.currency)} each {item.opened && `· Opened ${item.opened}`}</small>
        {item.expires && <small>{item.expires < data.today ? "Expired" : "Expires"} {item.expires}</small>}
        {stockNeeded(item) && <strong>Restock</strong>}
      </Stack>
      <footer className="desk-row">
        <Button secondary onClick={() => setEdit(item)}>Edit</Button>
        {view !== "Packing" && <Button secondary onClick={() => expense({ description:item.name, category:"Products", amount:String(item.price || "") })}>Record purchase</Button>}
      </footer>
    </article>)}
    {edit && <RecordEditor doc={doc} initial={edit} title="Product details" onClose={() => { setEdit(null); doc.report(""); }}>
      {(item, change) => <>
        <Details item={item} change={change} fields={[["name","Product or tool"],["quantity","In stock","number"],["minimum","Restock at","number"],
          ["price",`Unit cost (${data.settings.currency})`,"number"],["opened","Opened","date"],["expires","Expires","date"]]} />
        <CheckOption checked={item.shopping} onChange={shopping => change({ shopping })}>Add to shopping list</CheckOption>
        <CheckOption checked={item.packing} onChange={packing => change({ packing })}>Include in packing list</CheckOption>
      </>}
    </RecordEditor>}
  </section>;
}

export function Messages({ data, action }) {
  const doc = useDocument(data, action, "templates", {});
  const [language, setLanguage] = useState("id");
  const [kind, setKind] = useState("confirmation");
  const [recipient, setRecipient] = useState("");
  const [draft, setDraft] = useState(null);
  const [copy, setCopy] = useState("");
  const b = data.bookings.find(row => row.id === recipient);
  const invoice = b && data.invoices.find(i => i.booking_id === b.id);
  const key = `${language}-${kind}`;
  const original = templates[kind][language === "id" ? 1 : 2];
  const template = draft?.text ?? doc.value[key] ?? original;
  const issue = messageIssue(kind,b,invoice,data.today);
  const currency = n => money(n, data.settings.currency);
  const date = d => d && dateLabel(d, { year:"numeric" }, language === "id" ? "id-ID" : "en-GB");
  const tokens = { name:b?.name, studio:data.settings.businessName, service:b?.service_name, date:date(b?.date),
    time:b && `${b.time} (${data.settings.timezone})`, location:b?.address || b?.maps_url,
    due:date(invoice?.due), balance:invoice && currency(invoice.amount-invoice.paid),
    deposit:invoice && currency(Math.max(0,depositMinimum(invoice.amount)-invoice.paid)) };
  const rendered = template.replace(/\{(\w+)\}/g, (match, k) => Object.hasOwn(tokens,k) && tokens[k] || match);
  const problem = issue || (!validWhatsApp(b.phone) ? "This booking needs a valid WhatsApp number." :
    /\{[^}]*\}/.test(rendered) || !rendered.trim() ? "Fill in or remove any missing fields before opening WhatsApp." : "");
  const reset = () => { setCopy(""); setDraft(null); doc.report(""); };
  return <section className="panel padded desk message-editor">
    <Stack gap={3}>
      <Field label="Appointment"><select value={recipient} onChange={e => { setRecipient(e.target.value); setCopy(""); }}>
        <option value="">Select client and date</option>
        {data.bookings.filter(row => row.status !== "cancelled").map(row =>
          <option key={row.id} value={row.id}>{row.date} {row.time} · {row.name} · {row.status}</option>)}
      </select></Field>
      <Field label="Message"><select value={kind} onChange={e => { reset(); setKind(e.target.value); }}>
        {Object.entries(templates).map(([id,[label]]) => <option key={id} value={id}>{label}</option>)}
      </select></Field>
      <Field label="Language"><select value={language} onChange={e => { reset(); setLanguage(e.target.value); }}>
        <option value="id">Bahasa Indonesia</option><option value="en">English</option>
      </select></Field>
      <Field label="Reusable template"><textarea rows={5} maxLength={2000} value={template} onChange={e => {
        setCopy(""); setDraft({ text:e.target.value, base:draft?.base ?? doc.revision });
      }} /></Field>
      <small>{Object.keys(tokens).map(k => `{${k}}`).join(" ")}</small>
      <footer className="desk-row">
        <Button secondary disabled={!draft || doc.saving} onClick={async () => {
          if (await doc.save({ ...doc.value, [key]:template }, draft.base)) setDraft(null);
        }}>Save template</Button>
        <button className="text-button" onClick={() => { setCopy(""); setDraft({ text:original, base:doc.revision }); }}>Use default</button>
      </footer>
      {doc.error && <p role="alert">{doc.error}</p>}
    </Stack>
    <article className="draft-preview">
      <h2>WhatsApp draft</h2>
      {b && <p>{b.name} · {b.phone}</p>}
      {b && <blockquote>{rendered}</blockquote>}
      {problem ? <p role="status">{problem}</p> : <>
        <a className="button" href={`https://wa.me/${whatsapp(b.phone)}?text=${encodeURIComponent(rendered)}`} target="_blank" rel="noreferrer"><MessageCircle size={18} />Open draft</a>
        <button className="text-button" onClick={async () => {
          try { await navigator.clipboard.writeText(rendered); setCopy("Copied"); } catch { setCopy("Select the text above to copy."); }
        }}>Copy message</button><p role="status">{copy}</p>
      </>}
      <small>Review the message and send it yourself in WhatsApp.</small>
    </article>
  </section>;
}
