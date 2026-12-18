import React, { useState } from "react";
import { Button, Field, MoneyField, dateLabel, money } from "./ui-shared.jsx";
import { Plus, Trash2 } from "./icons.jsx";
import { pph21Label, pph21Line } from "../shared/invoice-withholding.js";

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

export function CollaborationFields({ draft, onChange, currency, shoot, onShoot, posting, onPosting, showSchedule }) {
  const { items, deduction, pph21 } = draft;
  const update = (patch) => onChange({ ...draft, ...patch });
  const itemChange = (key, patch) => update({ items: items.map((row) => row.key === key ? { ...row, ...patch } : row) });
  const field = (key) => ({ value: draft[key], onChange: (e) => update({ [key]: e.target.value }) });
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
  const withheld = lines.reduce((sum, line) => sum + line.withheld, 0);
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
      <Field label="Issued by"><textarea rows={2} maxLength={200} {...field("issuer")} /></Field>
      <Field label="Issuer address (optional)">
        <textarea rows={2} maxLength={300} autoComplete="off" {...field("issuerAddress")} />
      </Field>
      <p className="field-hint">Only enter an address you want to share on this invoice and its PDF.</p>
    </details>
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
      <p>Subtotal: {money(subtotal, currency)}</p>
      <div className="form-grid">
        <Field label="Deduction reason" required maxLength={80} value={deduction.label}
          onChange={(e) => update({ deduction: { ...deduction, label: e.target.value } })} />
        <MoneyField label={`Deduction (${currency})`} required currency={currency} value={deduction.amount}
          onChange={(e) => update({ deduction: { ...deduction, amount: e.target.value } })} />
      </div>
    </>}
    {pph21 && <>
      <p>Subtotal: {money(subtotal, currency)}</p>
      <p>{pph21Label}: −{money(withheld, currency)}</p>
    </>}
    <div className="invoice-total" aria-live="polite">
      <span>Total payable</span><strong>{money(subtotal - withheld - Number(deduction?.amount || 0), currency)}</strong>
    </div>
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
