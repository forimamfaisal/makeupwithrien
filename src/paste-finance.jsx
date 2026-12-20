import React, { useState } from "react";
import { Button, Field, MoneyField, money } from "./ui-shared.jsx";
import { activeInvoice, contactNumber, sum, valueOf } from "./studio-records.js";
import { matchBookings } from "./smart-paste.js";
import { expenseCategories } from "../shared/expenses.js";
import { feeSubtotal } from "../shared/invoice-withholding.js";
import { invoicePayment } from "../shared/money-alerts.js";

export function FinanceReview(props) {
  const {draft,data,busy,error,submit} = props;
  const Review = {brand:Brand,invoice:Personal,payment:Payment,expenses:Expenses}[draft.kind];
  return <section className="wa-pane paste-review">
    {data.settings.currency !== "IDR" && <p>Enter {data.settings.currency} amounts manually. Smart Paste only reads rupiah.</p>}
    <Review {...props} save={run=>event=>{event.preventDefault(); submit(run);}} />
    {busy && <p role="status">Saving...</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

function InvoiceOptions({options}) {
  return options.map(i=><option value={i.id} key={i.id}>{i.id} · {i.client}</option>);
}

function Payment({draft,data,action,commands,busy,save}) {
  const {currency} = data.settings;
  const bills = data.invoices.filter(i=>activeInvoice(i) && i.paid<i.amount);
  const phone = contactNumber(draft.fields.phone?.value);
  const matches = bills.filter(i=>draft.invoiceId ? i.id===draft.invoiceId :
    phone ? phone===contactNumber(i.phone) : i.client.toLowerCase()===draft.fields.name?.value?.toLowerCase());
  const [bill,select] = useState(matches.length===1 ? matches[0] : null);
  const [amount,change] = useState(String(draft.amount || ""));
  const [date,setDate] = useState(draft.paymentDate);
  const [verified,check] = useState(false);
  const current = bills.find(i=>i.id===bill?.id);
  const stale = bill && (!current || current.paid!==bill.paid || current.amount!==bill.amount);
  const duplicate = bill && data.payments.some(p=>p.invoice_id===bill.id && p.amount===Number(amount) && p.date===date);
  const expected = bill && invoicePayment(bill,data.today).now;
  const difference = Number(amount)-expected;
  const sender = [draft.fields.name?.value,draft.bank,draft.transferTime].filter(Boolean).join(" · ");
  return <form className="paste-review" onSubmit={save(async report=>{
    if (!verified || !current || stale || current.proof_pending) return;
    const result = await action(`/invoices/${bill.id}/payment`,{
      amount:Number(amount),date,expectedPaid:bill.paid,expectedTotal:bill.amount,verified,
    },"PATCH",r=>r.confirmError || "Payment recorded",report);
    if (result) commands.viewInvoice(bill.id);
  })}>
    <p>A message alone does not confirm payment. Check the sender, amount and date in your bank statement.</p>
    {sender && <strong>From the chat: {sender}</strong>}
    <Field label="Outstanding invoice">
      <select required value={bill?.id || ""} onChange={e=>{select(bills.find(i=>i.id===e.target.value));check(false);}}>
        <option value="">Choose an invoice</option>
        <InvoiceOptions options={[...matches,...bills.filter(i=>!matches.includes(i))]} />
      </select>
    </Field>
    {current && <p>{current.client} · {current.appointment_date || current.date} · Balance {money(current.amount-current.paid,currency)}</p>}
    {!bills.length && <p>No open balances. Check paid invoices before creating a new one.</p>}
    {stale ? <p role="alert">The invoice changed. Choose it again to review its current balance.</p> :
      current?.proof_pending ? <>
        <p>The client already uploaded proof. Review it instead of entering another payment.</p>
        <Button onClick={()=>commands.viewInvoice(bill.id)}>Review transfer</Button>
      </> : <>
        <section className="wa-grid">
          <MoneyField label={`Reported amount (${currency})`} required currency={currency} value={amount}
            onChange={e=>{change(e.target.value);check(false);}} />
          <Field label="Transfer date" type="date" value={date} max={data.today} required
            onChange={e=>{setDate(e.target.value);check(false);}} />
        </section>
        {bill && <p>Requested: {money(expected,currency)}{amount && ` · Difference: ${money(difference,currency)}`}</p>}
        {duplicate && <strong>Possible duplicate: same invoice, amount and date.</strong>}
        <label className="desk-check"><input type="checkbox" required checked={verified}
          onChange={e=>check(e.target.checked)} />I checked the bank credit and confirmed this payment is new.</label>
        <Button type="submit" disabled={busy || !bill || !verified || !date || Number(amount)<=0 || Number(amount)>bill.amount-bill.paid}>Verify and record payment</Button>
        {bill && Number(amount)>bill.amount-bill.paid && <p>The amount exceeds the outstanding balance.</p>}
      </>}
  </form>;
}

function Expenses({draft,data,action,commands,busy,save}) {
  const {currency} = data.settings;
  const blank = {description:"",amount:"",category:"Other",expanded:true};
  const [batchId] = useState(()=>crypto.randomUUID());
  const [rows,setRows] = useState(()=>(draft.items.length ? draft.items : [blank]).map((r,index)=>({
    description:r.description,category:r.category,amount:r.ambiguous ? "" : String(r.amount*(r.quantity || 1)),id:index,
    expanded:r.expanded || r.ambiguous,
  })));
  const [date,setDate] = useState(data.today);
  const [id,select] = useState("");
  const bill = data.invoices.find(i=>i.id===id);
  const costs = sum(data.expenses.filter(e=>e.invoice_id===id));
  const total = sum(rows,r=>Number(r.amount));
  const update = (row,patch)=>setRows(rows.map(r=>r===row ? {...row,...patch} : r));
  const duplicate = rows.some((row,index)=>[...data.expenses.filter(e=>e.date===date),...rows.slice(0,index)]
    .some(e=>Number(e.amount)===Number(row.amount) && e.description.trim().toLowerCase()===row.description.trim().toLowerCase()));
  return <form className="paste-review" onSubmit={save(async report=>{
    const result = await action("/expenses",{batchId,invoice_id:id,
      items:rows.map(r=>({description:r.description,category:r.category,amount:Number(r.amount),date}))},
    "POST",`${rows.length} expenses saved`,report);
    if (result && id) commands.viewInvoice(id);
    else if (result) commands.page("Income");
  })}>
    <p>{draft.items.length} lines with an amount. Check the date, add missing expenses and remove anything you don’t want to save.</p>
    <Field label="Expense date" type="date" required value={date} onChange={e=>setDate(e.target.value)} />
    <Field label="Link to job">
      <select value={id} onChange={e=>select(e.target.value)}>
        <option value="">General expense</option>
        <InvoiceOptions options={data.invoices.filter(activeInvoice)} />
      </select>
    </Field>
    {bill && <p>{bill.client} · {bill.appointment_date || bill.date} · {bill.collaboration?.campaign || bill.description}</p>}
    {rows.map((r,index)=><details className="desk-line expense-import" key={r.id}
      open={r.expanded} onInvalid={e=>{e.currentTarget.open=true;}}>
      <summary>
        <strong>{r.description || `Expense ${index+1}`}</strong>
        <b>{r.amount ? money(Number(r.amount),currency) : "Enter amount"}</b>
        <small>{r.category} · Edit expense {index+1}</small>
      </summary>
      <Field label="Description" maxLength={500} value={r.description} required onChange={e=>update(r,{description:e.target.value})}/>
      <section className="wa-grid">
        <Field label="Category"><select value={r.category} onChange={e=>update(r,{category:e.target.value})}>
          {expenseCategories.map(c=><option key={c}>{c}</option>)}
        </select></Field>
        <MoneyField label={`Amount (${currency})`} currency={currency} required value={r.amount} onChange={e=>update(r,{amount:e.target.value})}/>
      </section>
      <button type="button" className="text-button" onClick={()=>setRows(rows.filter(item=>item!==r))}>Remove expense {index+1}</button>
    </details>)}
    <Button secondary disabled={rows.length>=50} onClick={()=>setRows([...rows,{...blank,id:crypto.randomUUID()}])}>Add expense</Button>
    <strong>Total: {money(total,currency)}</strong>
    {bill && <p>Estimated billed margin before taxes and refunds: {money((bill.collaboration ? feeSubtotal(bill.collaboration) : bill.amount)-costs-total,currency)}</p>}
    {duplicate && <label className="desk-check"><input type="checkbox" required />Same description, date and amount. I checked these are separate expenses.</label>}
    {rows.length>50 && <p>Keep up to 50 expenses per import.</p>}
    <Button type="submit" disabled={busy || !rows.length || rows.length>50}>Save expenses</Button>
  </form>;
}

function Personal({draft,data,commands}) {
  const [first,...rest] = draft.items;
  const matches = matchBookings(data.bookings,draft);
  const client = draft.fields.name?.value || "";
  const phone = draft.fields.phone?.value || "";
  const existing = data.invoices.filter(i=>i.id===draft.invoiceId || (phone && contactNumber(i.phone)===contactNumber(phone)) ||
    (client && i.client.toLowerCase()===client.toLowerCase()));
  const service = data.services.find(s=>String(s.id)===draft.fields.serviceId?.value);
  return <>
    {existing.map(i=><Button key={i.id} secondary onClick={()=>commands.viewInvoice(i.id)}>View {i.client} · {i.id}</Button>)}
    {matches.map(b=>{
      const bill = data.invoices.find(i=>i.booking_id===b.id);
      return !b.deletedInvoice && !bill && <Button key={b.id} onClick={()=>commands.bookingInvoice(b)}>Invoice {b.name} · {b.date} at the booking price</Button>;
    })}
    <p>For a separate job, review these items in the invoice builder. Use the existing invoice for a balance payment.</p>
    <strong>{client || "Name missing"} · {phone || "Number missing"}</strong>
    <ItemSummary draft={draft} currency={data.settings.currency}/>
    <Button onClick={()=>commands.draft({
      client,phone,description:first?.description || service?.name || "",
      amount:first ? first.ambiguous ? "" : String(first.amount*first.quantity) : String(service?.price || ""),
      items:rest.map(item=>({description:item.description,quantity:item.quantity,price:item.ambiguous ? "" : item.amount})),
    })}>Review standalone invoice</Button>
  </>;
}

function ItemSummary({draft,currency}) {
  return draft.items.length ? <section>{draft.items.map((item,index)=><p key={index} className="desk-line">
    {item.quantity} × {item.description} · {item.ambiguous ? "Check unit price" : money(item.amount,currency)} · Message {item.message}
  </p>)}</section> : <p>No priced lines found. Enter the fees in the invoice builder.</p>;
}

const profileFields = {name:"Legal name",brand:"Brand",npwp:"Client NPWP",address:"Billing address",
  contact:"Marketing contact",finance:"Finance contact",phone:"Phone",email:"Finance email",paymentTerms:"Payment terms"};

function Brand({draft,data,action,commands,save,busy}) {
  const [profiles,setProfiles] = useState(()=>valueOf(data,"brands"));
  const [revision,setRevision] = useState(data.tools.brands?.revision ?? 0);
  const [profile,setProfile] = useState(null);
  const [values,set] = useState(draft.billing);
  const [saved,setSaved] = useState(false);
  const issuer = valueOf(data,"issuer")[0] || {};
  const similar = profiles.filter(p=>["name","brand","npwp"].some(k=>values[k] && p[k] &&
    p[k].replace(/[ .-]/g,"").toLowerCase()===values[k].replace(/[ .-]/g,"").toLowerCase()));
  const existing = data.invoices.filter(i=>i.collaboration && ((values.po && i.collaboration.po===values.po) ||
    (values.campaign && i.collaboration.campaign===values.campaign)));
  function change(key,value) {
    set({...values,[key]:value});
    if (key in profileFields) setSaved(false);
  }
  function openDraft() {
    const {brand,name,email,phone,finance,contact,address,paymentTerms,po,contract,campaign,npwp} = values;
    commands.draft({
      client:name || "",email:email || "",phone:phone || "",shoot:draft.shoot,posting_date:draft.posting,
      collaboration:{
        brandId:profile?.id,brand:brand || name || "",contact:finance || contact || "",address:address || "",
        campaign:campaign || "",paymentTerms:paymentTerms || "",po:po || "",contract:contract || "",
        issuer:issuer.name || data.settings.businessName,issuerAddress:issuer.address || "",
        signer:issuer.signer,role:issuer.role,city:issuer.city,
        tax:{clientNpwp:npwp || "",issuerNpwp:issuer.npwp || ""},
        items:draft.items.length ? draft.items.map(r=>({description:r.description,quantity:r.quantity,
          unitAmount:r.ambiguous ? "" : r.amount})) : [{description:"",amount:"",quantity:1}],
      },
    });
  }
  return <form className="paste-review" onSubmit={save(async report=>{
    const entry = {id:profile?.id || crypto.randomUUID(),...Object.fromEntries(Object.keys(profileFields).map(k=>[k,values[k] || ""]))};
    const value = [...profiles.filter(p=>p.id!==entry.id),entry];
    const result = await action("/studio/tools/brands",{revision,value},
      "PUT","Brand profile saved",report);
    if (result) {setProfiles(value);setRevision(result.revision);setProfile(entry);setSaved(true);}
  })}>
    {draft.conflicts.length>0 && <p role="alert">Check conflicting fields: {draft.conflicts.join(", ")}. Studio left them out.</p>}
    {similar.length>0 && <p>Possible match: {similar.map(p=>p.name).join(", ")}. Choose a profile to compare changes.</p>}
    <Field label="Brand Book">
      <select disabled={saved || busy} value={profile?.id || ""} onChange={e=>{
        const selected = profiles.find(p=>p.id===e.target.value);
        setProfile(selected);
        set({...selected,...draft.billing});
      }}>
        <option value="">New profile or invoice only</option>
        {profiles.map(p=><option key={p.id} value={p.id}>{p.name} · {p.brand}</option>)}
      </select>
    </Field>
    <section className="wa-grid">
      {Object.entries(profileFields).map(([key,label])=><section key={key} className="wa-field">
        {["paymentTerms","address"].includes(key) ?
          <Field label={label}><textarea rows={2} value={values[key] || ""} onChange={e=>change(key,e.target.value)}/></Field> :
          <Field label={label} value={values[key] || ""} type={key==="email" ? "email" : "text"} required={key==="name"}
            autoComplete="off" onChange={e=>change(key,e.target.value)}/>}
        {profile?.[key] && profile[key]!==values[key] && <small>Current: {profile[key]}</small>}
      </section>)}
    </section>
    <Button type="submit" secondary disabled={busy || saved || (!profile && similar.some(p=>p.name===values.name))}>
      {saved ? "Profile saved" : profile ? "Update brand profile" : "Save to Brand Book"}
    </Button>
    <h2>Collaboration invoice</h2>
    <p>You can draft this invoice without saving a profile. Check the fees, taxes and due date in the builder.</p>
    {["campaign","po","contract"].map((key,i)=><Field key={key} label={["Campaign","Purchase order","Contract / SPK"][i]}
      value={values[key] || ""} onChange={e=>change(key,e.target.value)}/>)}
    <ItemSummary draft={draft} currency={data.settings.currency}/>
    {draft.shoot && <p>Proposed shoot: {draft.shoot.date}, {draft.shoot.start}–{draft.shoot.end}</p>}
    {draft.mentionsTax && <strong>The chat mentions PPh 21. Check the tax option in the builder before issuing.</strong>}
    {draft.posting && <p>Post by {draft.posting}</p>}
    {existing.map(i=><Button secondary key={i.id} onClick={()=>commands.viewInvoice(i.id)}>Check matching invoice {i.id}</Button>)}
    <Button onClick={openDraft} disabled={busy}>Review collaboration invoice</Button>
  </form>;
}
