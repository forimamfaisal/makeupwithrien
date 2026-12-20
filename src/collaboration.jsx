import React, { useState } from "react";
import { Button, Field, MoneyField, dateLabel, money } from "./ui-shared.jsx";
import { Plus, Trash2 } from "./icons.jsx";
import { collaborationAmounts, pph21Label, pph21Line } from "../shared/invoice-withholding.js";

const blankShoot = { date: "", start: "", end: "" };
const blankItem = { description: "", amount: "", quantity: "1" };
export const emptyCollaboration = {
  brand: "", campaign: "", address: "", contact: "", po: "", issuer: "", issuerAddress: "",
  items: [{ ...blankItem, key: 0 }], deduction: null, paymentTerms: "", quantityLabel: "Quantity", pph21: null,
};

const amountField = (item, mode) => mode === "net" ? "netAmount" : item.grossAmountField ?? "unitAmount";
const amountLabels = { netAmount: "Neto per item", grossLineAmount: "Bruto per item", unitAmount: "Bruto per unit" };

export function collaborationPayload(draft) {
  return {
    ...draft,
    tax: draft.tax && {
      ...draft.tax,
      ...(draft.tax.dpp != null && { dpp:Number(draft.tax.dpp), ppn:Number(draft.tax.ppn) }),
    },
    items: draft.items.map((item) => ({
      description: item.description, quantity: Number(item.quantity),
      [amountField(item, draft.pph21)]: Number(item.amount),
    })),
    deduction: !draft.pph21 && draft.deduction ? { ...draft.deduction, amount: Number(draft.deduction.amount) } : null,
  };
}

function ShootFields({ value, onChange }) {
  const field = (key) => ({ required: true, value: value[key], onChange: (e) => onChange({ ...value, [key]: e.target.value }) });
  return <>
    <Field label="Shoot date" type="date" {...field("date")} />
    <div className="form-grid">
      <Field label="Start time" type="time" {...field("start")} />
      <Field label="End time" type="time" {...field("end")} />
    </div>
  </>;
}

function TaxReferences({ value, onChange }) {
  const field = key => ({ value:value[key] ?? "", onChange:e => onChange({ ...value, [key]:e.target.value }) });
  return <>
    <p className="field-hint">Use the number and date on each issued document. Studio does not issue an official Faktur Pajak or Bukti Potong.</p>
    {[["faktur","Faktur Pajak"],["buktiPotong","Bukti Potong"]].map(([key,title]) =>
      <section key={key} className="form-grid">
        <Field label={`${title} number`} maxLength={60} autoComplete="off"
          required={!!value[key+"Date"]} {...field(key)} />
        <Field label={`${title} date`} type="date" required={!!value[key]} {...field(key+"Date")} />
      </section>)}
  </>;
}

export function TaxReferenceEditor({ invoice, action }) {
  const previous = invoice.collaboration.taxRefs ?? {};
  const [refs, edit] = useState(previous);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await action(`/invoices/${invoice.id}/tax-references`, { references:refs, previous },
        "PATCH", "Tax references updated", setError);
    } finally {
      setBusy(false);
    }
  }
  return <details className="panel padded collaboration-billing collaboration-tax">
    <summary>Faktur Pajak &amp; Bukti Potong</summary>
    <form onSubmit={save}>
      <p className="field-hint">Updates the private link and future PDF downloads. Amounts and payments stay locked.</p>
      <TaxReferences value={refs} onChange={edit} />
      {error && <p role="alert" className="error">{error}</p>}
      <Button type="submit" disabled={busy}>Save tax references</Button>
    </form>
  </details>;
}

function TaxFields({ tax, refs, currency, update }) {
  const setTax = patch => update({ tax:{ ...tax, ...patch } });
  const field = key => ({ value:tax[key] ?? "", onChange:e => setTax({ [key]:e.target.value }) });
  return <fieldset className="bill-extra collaboration-tax">
    <legend>Tax details</legend>
    <p className="field-hint">Use the legal names and registered addresses under Billing details. Only PDFs downloaded by the owner in Studio show full NPWPs. The client link shows the last four digits.</p>
    <section className="form-grid">
      <Field label="Client NPWP" inputMode="numeric" maxLength={24} autoComplete="off" {...field("clientNpwp")} />
      <Field label="Issuer NPWP" inputMode="numeric" maxLength={24} autoComplete="off" {...field("issuerNpwp")} />
    </section>
    <p className="field-hint">Enter 15 or 16 digits, including leading zeros.</p>
    <label className="checkbox-field">
      <input type="checkbox" checked={tax.dpp != null} onChange={e =>
        setTax(e.target.checked ? { dpp:"", ppn:"" } : { dpp:undefined, ppn:undefined })} />
      Add PPN to fees
    </label>
    {tax.dpp != null && <>
      <p className="field-hint">Enter fees before PPN. Copy the DPP and PPN amounts from the tax calculation. Only PPN increases the total.</p>
      <section className="form-grid">
        <MoneyField label={`Tax base / DPP (${currency})`} currency={currency} required min="1" {...field("dpp")} />
        <MoneyField label={`PPN (${currency})`} currency={currency} required min="0" {...field("ppn")} />
      </section>
    </>}
    <TaxReferences value={refs} onChange={taxRefs => update({ taxRefs })} />
    <p className="field-hint">Document numbers and dates appear on the private link and PDFs. You can add them after payment.</p>
  </fieldset>;
}

export function CollaborationFields({ draft, onChange, currency, shoot, onShoot, posting, onPosting, showSchedule, isOwner }) {
  const { items, deduction, pph21 } = draft;
  const update = (patch) => onChange({ ...draft, ...patch });
  const itemChange = (key, patch) => update({ items: items.map((row) => row.key === key ? { ...row, ...patch } : row) });
  const field = (key) => ({ value: draft[key] ?? "", onChange: (e) => update({ [key]: e.target.value }) });
  const lines = items.map((item) => {
    const input = Number(item.amount) * (amountField(item, pph21) === "unitAmount" ? Number(item.quantity) : 1);
    return pph21 ? pph21Line(input, pph21) : { gross: input, withheld: 0 };
  });
  function grossInputs() {
    return items.map((item, index) => {
      const quantity = Number(item.quantity) || 1;
      const gross = lines[index].gross;
      const unitAmount = gross / quantity;
      return Number.isInteger(unitAmount)
        ? { ...item, grossAmountField: "unitAmount", amount: item.amount === "" ? "" : unitAmount }
        : { ...item, grossAmountField: "grossLineAmount", amount: gross };
    });
  }
  const subtotal = lines.reduce((sum, line) => sum + line.gross, 0);
  const withheld = pph21 ? lines.reduce((sum, line) => sum + line.withheld, 0) : Number(deduction?.amount || 0);
  const totals = collaborationAmounts(subtotal, Number(draft.tax?.ppn || 0), withheld);
  return <>
    <div className="form-grid">
      <Field label="Brand" required maxLength={100} {...field("brand")} />
      <Field label="Campaign (optional)" maxLength={120} {...field("campaign")} />
    </div>
    <details className="collaboration-billing">
      <summary>Billing details &amp; PO (optional)</summary>
      <p className="small-copy muted">These details appear on the shared invoice.</p>
      <Field label="Billing address"><textarea rows={2} maxLength={300} {...field("address")} /></Field>
      <div className="form-grid">
        <Field label="Contact person (PIC)" maxLength={100} {...field("contact")} />
        <Field label="PO number" maxLength={80} {...field("po")} />
      </div>
      <Field label="Issuer address (optional)">
        <textarea rows={2} maxLength={300} autoComplete="off" {...field("issuerAddress")} />
      </Field>
      <p className="field-hint">Only enter an address you want to share on this invoice and its PDF.</p>
      <section className="form-grid">
        <Field label="Contract / SPK number" maxLength={100} required={!!draft.contractDate} {...field("contract")} />
        <Field label="Contract date" type="date" {...field("contractDate")} />
        <Field label="Service period" maxLength={100} {...field("period")} />
        <Field label="BAST number" maxLength={100} {...field("handover")} />
        <Field label="Signatory" maxLength={100} {...field("signer")} />
        <Field label="Role" maxLength={80} {...field("role")} />
        <Field label="City of issue" maxLength={80} {...field("city")} />
      </section>
    </details>
    {isOwner && <label className="checkbox-field">
      <input type="checkbox" checked={!!(draft.tax || draft.taxRefs)}
        onChange={e => update(e.target.checked ? { tax:{} } : { tax:undefined, taxRefs:undefined })} />
      NPWP, PPN &amp; tax documents
    </label>}
    {isOwner && (draft.tax || draft.taxRefs) && <TaxFields tax={draft.tax ?? {}} refs={draft.taxRefs ?? {}}
      update={update} currency={currency} />}
    <Field label="Judul kolom jumlah" maxLength={40} placeholder="Quantity Video" {...field("quantityLabel")} />
    <label className="checkbox-field">
      <input type="checkbox" checked={!!pph21} disabled={!!deduction}
        onChange={(e) => update({
          pph21: e.target.checked ? "gross" : null,
          ...(pph21 === "net" && { items: grossInputs() }),
        })} />
      {pph21Label}
    </label>
    {pph21 && <Field label="Cara input PPh 21">
      <select value={pph21} onChange={(e) => {
        const mode = e.target.value;
        update({ pph21: mode, items: mode === "gross" ? grossInputs() : items.map((item, index) => ({
          ...item, amount: item.amount === "" ? "" : lines[index].net,
        })) });
      }}>
        <option value="gross">Bruto</option>
        <option value="net">Neto per item</option>
      </select>
    </Field>}
    {items.map((item, index) => (
      <section className="collaboration-item" key={item.key}>
        <Field label={items.length === 1 ? "Package and included services" : "Item " + (index + 1)}>
          <textarea required maxLength={4000} rows={3} value={item.description}
            onChange={(e) => itemChange(item.key, { description: e.target.value })} />
        </Field>
        <section className="form-grid">
          <Field label={`Jumlah item ${index + 1}`} type="number" required min="1" max="10000" value={item.quantity}
            onChange={(e) => itemChange(item.key, { quantity: e.target.value })} />
          <MoneyField label={`${!pph21 && amountField(item, pph21) === "unitAmount" ? "Fee" : amountLabels[amountField(item, pph21)]} (${currency})`}
            required currency={currency} value={item.amount} onChange={(e) => itemChange(item.key, { amount: e.target.value })} />
        </section>
        {items.length > 1 && <button type="button" className="icon-button" aria-label={`Remove item ${index + 1}`}
          onClick={() => update({ items: items.filter((row) => row.key !== item.key) })}>
          <Trash2 size={16} aria-hidden="true" />
        </button>}
      </section>
    ))}
    {items.length < 10 && <Button secondary onClick={() => update({ items: [...items, { ...blankItem, key: items.at(-1).key + 1 }] })}>
      <Plus size={16} aria-hidden="true" /> Tambah item
    </Button>}
    <label className="checkbox-field">
      <input type="checkbox" checked={!!deduction} disabled={!!pph21}
        onChange={(e) => update({ deduction: e.target.checked ? { label: "", amount: "" } : null })} />
      Apply an agreed deduction
    </label>
    {deduction && <>
      <div className="form-grid">
        <Field label="Deduction reason" required maxLength={80} value={deduction.label}
          onChange={(e) => update({ deduction: { ...deduction, label: e.target.value } })} />
        <MoneyField label={`Deduction (${currency})`} required currency={currency} value={deduction.amount}
          onChange={(e) => update({ deduction: { ...deduction, amount: e.target.value } })} />
      </div>
    </>}
    <section aria-live="polite">
      {(pph21 || deduction || draft.tax?.dpp != null) && <p className="invoice-total">Subtotal <b>{money(subtotal, currency)}</b></p>}
      {draft.tax?.dpp != null && <p className="invoice-total">PPN <b>{money(totals.ppn, currency)}</b></p>}
      {(pph21 || deduction) && <p className="invoice-total">{pph21 ? pph21Label : deduction.label || "Deduction"} <b>−{money(withheld, currency)}</b></p>}
      <p className="invoice-total">Total payable <strong>{money(totals.payable, currency)}</strong></p>
    </section>
    <Field label="Payment terms (optional)">
      <textarea rows={3} maxLength={600} {...field("paymentTerms")} />
    </Field>
    <p className="field-hint">Shown on the invoice and PDF. Terms do not change the total.</p>
    {showSchedule && <>
    <Field label="Posting deadline (optional)" type="date" value={posting} onChange={(e) => onPosting(e.target.value)} />
    <p className="field-hint">Private to Studio. A posting deadline never blocks appointments.</p>
    <label className="checkbox-field">
      <input type="checkbox" checked={!!shoot} onChange={(e) => onShoot(e.target.checked ? blankShoot : null)} />
      Reserve shoot time on the Studio calendar
    </label>
    {shoot && <ShootFields value={shoot} onChange={onShoot} />}
    </>}
  </>;
}

export function CollaborationSchedule({ invoice, action }) {
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { shoot, posting_date: posting, collaboration } = invoice;
  async function save(value) {
    setBusy(true);
    setError("");
    try {
      if (await action("/invoices/" + invoice.id + "/shoot", { shoot: value }, "PATCH",
        value ? "Shoot reserved" : "Shoot released", setError)) setEditing(null);
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel padded collaboration-schedule">
    <h2>{collaboration.brand}{collaboration.campaign && " · " + collaboration.campaign}</h2>
    {posting && <p>Post by {dateLabel(posting, { year: "numeric" })}</p>}
    {shoot && <p>Shoot: {dateLabel(shoot.date, { year: "numeric" })} · {shoot.start}–{shoot.end}</p>}
    {editing && !invoice.cancelled_at ? <form onSubmit={(e) => { e.preventDefault(); save(editing); }}>
      <ShootFields value={editing} onChange={setEditing} />
      <div className="button-row">
        <Button type="submit" disabled={busy}>Save shoot time</Button>
        <Button secondary disabled={busy} onClick={() => { setEditing(null); setError(""); }}>Cancel</Button>
      </div>
    </form> : (!invoice.cancelled_at || shoot) && <div className="button-row">
      {!invoice.cancelled_at && <Button secondary disabled={busy} onClick={() => setEditing(shoot || blankShoot)}>{shoot ? "Edit shoot time" : "Reserve shoot time"}</Button>}
      {shoot && <button type="button" className="text-button" disabled={busy}
        onClick={() => { if (confirm("Release this shoot time? The invoice stays unchanged.")) save(null); }}>Release shoot time</button>}
    </div>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
