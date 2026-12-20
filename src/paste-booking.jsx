import React, { useState } from "react";
import { Button, Field, MoneyField, money, validWhatsApp, whatsapp } from "./ui-shared.jsx";
import { offsetBookingTime } from "./studio-booking-time.js";
import { sameClient } from "./smart-paste.js";
import { matchingContact, valueOf } from "./studio-records.js";

const questions = {
  name:"Nama", phone:"Nomor WhatsApp", serviceId:"Paket makeup dan tambahan hairdo, hijabdo atau retouch",
  date:"Tanggal lengkap acara", partySize:"Jumlah orang", readyBy:"Jam selesai makeup (pagi atau sore)",
  address:"Alamat lengkap atau link Google Maps",
};
export function MissingReply({missing,phone,remaining,append}) {
  const [status,report] = useState("");
  const [reply,write] = useState("");
  const text = `Halo kak, boleh bantu lengkapi detail ini ya?\n\n${missing.map(([key])=>questions[key]+":").join("\n")}\n\nNanti aku cek jadwal dan transportasinya. Terima kasih kak!`;
  return <details className="paste-reply">
    <summary>Prepare WhatsApp reply</summary>
    <p className="invoice-lines">{text}</p>
    <section className="wa-actions">
      <Button secondary onClick={async ()=>{
        try { await navigator.clipboard.writeText(text); report("Reply copied"); }
        catch { report("Select the reply and copy it manually."); }
      }}>Copy reply</Button>
      {validWhatsApp(phone) && <a className="button secondary" target="_blank" rel="noreferrer"
        href={`https://wa.me/${whatsapp(phone)}?text=${encodeURIComponent(text)}`}>Open WhatsApp draft</a>}
    </section>
    <p role="status">{status}</p>
    {remaining>0 && <>
      <Field label="Paste the client’s reply"><textarea value={reply} maxLength={remaining} rows={3}
        onChange={e=>write(e.target.value)} /></Field>
      <Button secondary disabled={!reply.trim()} onClick={e=>{
        append(e,reply);
        write("");
        report("Review the updated details. Manual edits stay in place.");
      }}>Update draft</Button>
    </>}
  </details>;
}

export function ClientReview({draft,data,submit,action,commands,busy,error}) {
  const [clients] = useState(()=>valueOf(data,"clients"));
  const [revision] = useState(data.tools.clients?.revision ?? 0);
  const [profile,choose] = useState(null);
  const labels = {name:"Client name",phone:"WhatsApp",email:"Email",preferences:"Makeup preferences",shade:"Foundation shade"};
  const incoming = Object.fromEntries(Object.keys(labels).filter(k=>draft.fields[k]?.value).map(k=>[k,draft.fields[k].value]));
  const [values,edit] = useState(incoming);
  const matches = clients.filter(c=>c.id!==profile?.id && sameClient(c,values));
  const duplicate = matches.some(c=>matchingContact(c,values));
  function save(event) {
    event.preventDefault();
    if (duplicate) return;
    submit(async report=>{
      const entry = {...(profile || {id:crypto.randomUUID(),references:[],bookings:[],consent:false}),...values};
      const value = [...clients.filter(c=>c.id!==entry.id),entry];
      if (await action("/studio/tools/clients",{value,revision},"PUT","Client profile saved",report))
        commands.client(entry.id);
    });
  }
  return <form className="wa-pane paste-review" onSubmit={save}>
    <Field label="Client Book">
      <select value={profile?.id || ""} onChange={e=>{
        const next = clients.find(c=>c.id===e.target.value);
        choose(next);
        edit({...Object.fromEntries(Object.keys(labels).map(k=>[k,next?.[k] || ""])),...incoming});
      }}>
        <option value="">New profile</option>
        {clients.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone || c.email}</option>)}
      </select>
    </Field>
    {matches.length>0 && <p>Possible match: {matches.map(c=>c.name).join(", ")}. {duplicate ?
      "Choose the existing profile or correct the phone or email." : "Check the contact before saving."}</p>}
    {Object.entries(labels).map(([key,label])=><section className="wa-field" key={key}>
      <Field label={label} type={key==="email" ? "email" : key==="phone" ? "tel" : "text"}
        value={values[key] || ""} required={key==="name"} onChange={e=>edit({...values,[key]:e.target.value})}/>
      {draft.fields[key]?.conflict && <small>Conflicting values. Check the original messages.</small>}
      {profile?.[key] && profile[key]!==values[key] &&
        <Button secondary onClick={()=>edit({...values,[key]:profile[key]})}>Keep current: {profile[key]}</Button>}
    </section>)}
    <p>Use Client Book to link appointments and manage consent for photos or sensitivities.</p>
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={busy || duplicate}>{profile ? "Update profile" : "Save client profile"}</Button>
  </form>;
}

export function BookingUpdate(props) {
  const {data,matches,commands} = props;
  const [booking,select] = useState(matches.length === 1 ? matches[0] : null);
  const options = data.bookings.filter(b=>["pending","confirmed"].includes(b.status));
  return <section className="wa-pane paste-review">
    <Field label="Which booking?">
      <select value={booking?.id || ""} onChange={e=>select(options.find(b=>b.id===e.target.value))}>
        <option value="">Choose a booking</option>
        {options.map(b=><option key={b.id} value={b.id}>{matches.includes(b) ? "Match: " : ""}{b.name} · {b.date} · {b.id}</option>)}
      </select>
    </Field>
    {!options.length && <p>No pending or confirmed bookings. Go back and choose New booking.</p>}
    {booking && (props.draft.kind==="cancel" ?
      <p>Check {booking.name}’s appointment on {booking.date} at {booking.time}. Nothing has been cancelled. Open the booking to review payments and confirm cancellation.</p> :
      <Changes key={booking.id} {...props} booking={booking} />)}
    {booking && <Button secondary onClick={()=>commands.booking(booking.id)}>View original booking</Button>}
  </section>;
}

function Changes({draft,booking:b,data,submit,action,commands,busy,error}) {
  const {fields:f} = draft;
  const {currency} = data.settings;
  const [patch,edit] = useState({});
  const [move,setMove] = useState(draft.kind==="move");
  const invoice = data.invoices.find(i=>i.booking_id===b.id);
  const locked = !!(b.deletedInvoice || invoice && (invoice.paid || invoice.proof_pending || invoice.breakdown ||
    data.paymentHistory?.some(p=>p.invoice_id===invoice.id)));
  const options = [
    ["address","Makeup address","address"], ["maps_url","Google Maps link","maps_url","url"],
    ["patokan","Landmark","patokan"], ["ready_by","Ready by","readyBy","time"],
    ["service_id","Package","serviceId","service"], ["party_size","People","partySize","number"],
    ["transport_fee","Transport","transport","money"],
  ];
  const change = (key,value) => edit({...patch,[key]:value});
  const service = data.services.find(s=>String(s.id)===String(patch.service_id ?? b.service_id));
  const party = Number(patch.party_size ?? b.party_size);
  const changedPackage = "service_id" in patch || "party_size" in patch;
  const price = changedPackage ? service?.price*party : b.price;
  const ready = patch.ready_by ?? b.ready_by;
  const retime = "ready_by" in patch || changedPackage && ready;
  const start = retime ? offsetBookingTime(ready,-(changedPackage ? service?.duration*party : b.duration)) : b.time;
  const save = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit(async report=>{
      const values = move ? {date:form.get("date"),time:form.get("time"),fromDate:b.date,fromTime:b.time,confirmed:true} :
        {...patch,expected:{date:b.date,time:b.time,...Object.fromEntries(Object.keys(patch).map(k=>[k,b[k]]))},
          ...(retime && {time:start}), ...("transport_fee" in patch && {transport_fee:Number(patch.transport_fee)})};
      if (await action(`/studio/bookings/${b.id}${move ? "/move" : ""}`,values,move ? "POST" : "PATCH","Booking updated",report))
        commands.booking(b.id);
    });
  };
  return <form onSubmit={save} className="paste-review">
    <p>{b.name} · {b.phone} · {b.date} at {b.time}</p>
    {locked && <p>Payment or invoice history locks the package, number of people and transport.</p>}
    <label className="desk-check"><input type="checkbox" checked={move} onChange={e=>setMove(e.target.checked)} />
      Move date and time only{f.date?.value && ` (${f.date.value})`}</label>
    {move ? <section className="wa-grid">
      <Field label="New date" name="date" type="date" min={data.today} required defaultValue={f.date?.value || ""} />
      <Field label="Start time" name="time" type="time" defaultValue={b.time} required />
    </section> : <>
      <strong>Choose what to change</strong>
      {options.map(([key,label,field,type])=>{
        const source = f[field];
        const value = patch[key] ?? source?.value ?? b[key] ?? "";
        const display = val=>type==="service" ? data.services.find(s=>String(s.id)===String(val))?.name :
          type==="money" && val!=null ? money(Number(val),currency) : val;
        const disabled = locked && ["service","number","money"].includes(type);
        const input = {required:["time","money","number","service"].includes(type),value,
          onChange:e=>change(key,e.target.value),"aria-label":`New ${label}`};
        return <section className="desk-line" key={key}>
          <label className="desk-check"><input type="checkbox" disabled={disabled} checked={key in patch}
            onChange={e=>{
              if(e.target.checked) change(key,value);
              else { const next={...patch}; delete next[key]; edit(next); }
            }} />{label}</label>
          <p>Current: {display(b[key]) || "Not set"}</p>
          {source?.value ? <p>Message {source.message || source.messages?.join(", ")}: {display(source.value)}</p> :
            source && <p>Check the original chat. No clear match.</p>}
          {key in patch && (type==="money" ? <MoneyField label="New transport" currency={currency} {...input}/> :
            type==="service" ? <select {...input}>{data.services.filter(s=>s.active || s.id===b.service_id)
              .map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select> :
            <Field label={`New ${label}`} type={type || "text"} {...(type==="number" && {min:1,max:8})} {...input}/>)}
        </section>;
      })}
      {"address" in patch && (b.maps_url || b.patokan) && <p>Check the existing map and landmark before changing the address.</p>}
      {retime && <p>New start: {start || "Check the finish time"}</p>}
      {(changedPackage || "transport_fee" in patch) && <p>Package and transport: {money(price+Number(patch.transport_fee ?? b.transport_fee),currency)}. Check the linked invoice after saving.</p>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    <Button type="submit" disabled={busy || !move && (!Object.keys(patch).length || !start)}>
      {busy ? "Saving..." : move ? "Move appointment" : "Save selected changes"}
    </Button>
  </form>;
}
