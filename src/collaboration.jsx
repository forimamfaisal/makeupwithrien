import React, { useState } from "react";
import { Button, Field, Modal, MoneyField, dateLabel, money } from "./ui-shared.jsx";
import { Plus, Trash2 } from "./icons.jsx";

const blankShoot = { date: "", start: "", end: "" };
const blankItem = { description: "", amount: "" };
export const emptyCollaboration = {
  brand: "", campaign: "", address: "", contact: "", po: "", issuer: "", issuerAddress: "",
  items: [{ ...blankItem, key: 0 }], deduction: null, paymentTerms: "",
};

export function collaborationPayload(draft) {
  return {
    ...draft,
    items: draft.items.map(({ description, amount }) => ({ description, amount: Number(amount) })),
    deduction: draft.deduction && { ...draft.deduction, amount: Number(draft.deduction.amount) },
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

export function CollaborationFields({ draft, onChange, currency, shoot, onShoot, posting, onPosting }) {
  const { items, deduction } = draft;
  const update = (patch) => onChange({ ...draft, ...patch });
  const itemChange = (key, patch) => update({ items: items.map((row) => row.key === key ? { ...row, ...patch } : row) });
  const field = (key) => ({ value: draft[key], onChange: (e) => update({ [key]: e.target.value }) });
  const subtotal = items.reduce((sum, item) => sum + Number(item.amount), 0);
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
    {items.map((item, index) => (
      <div className="collaboration-item" key={item.key}>
        <Field label={items.length === 1 ? "Package and included services" : "Item " + (index + 1)}>
          <textarea required maxLength={300} rows={2} value={item.description}
            onChange={(e) => itemChange(item.key, { description: e.target.value })} />
        </Field>
        <MoneyField label={`Fee (${currency})`} required currency={currency} value={item.amount}
          onChange={(e) => itemChange(item.key, { amount: e.target.value })} />
        {items.length > 1 && <button type="button" className="icon-button" aria-label={`Remove item ${index + 1}`}
          onClick={() => update({ items: items.filter((row) => row.key !== item.key) })}>
          <Trash2 size={16} aria-hidden="true" />
        </button>}
      </div>
    ))}
    {items.length < 10 && <Button secondary onClick={() => update({ items: [...items, { ...blankItem, key: items.at(-1).key + 1 }] })}>
      <Plus size={16} aria-hidden="true" /> Tambah item
    </Button>}
    <label className="checkbox-field">
      <input type="checkbox" checked={!!deduction}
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
    <div className="invoice-total" aria-live="polite">
      <span>Total payable</span><strong>{money(subtotal - Number(deduction?.amount || 0), currency)}</strong>
    </div>
    <Field label="Payment terms (optional)">
      <textarea rows={3} maxLength={600} {...field("paymentTerms")} />
    </Field>
    <p className="field-hint">Shown on the invoice and PDF. Terms do not change the total.</p>
    <Field label="Posting deadline (optional)" type="date" value={posting} onChange={(e) => onPosting(e.target.value)} />
    <p className="field-hint">Private to Studio. A posting deadline never blocks appointments.</p>
    <label className="checkbox-field">
      <input type="checkbox" checked={!!shoot} onChange={(e) => onShoot(e.target.checked ? blankShoot : null)} />
      Reserve shoot time on the Studio calendar
    </label>
    {shoot && <ShootFields value={shoot} onChange={onShoot} />}
  </>;
}

export function CancelCollaborationDialog({ invoice, currency, hasPayments, action, onClose }) {
  const [releaseSchedule, setReleaseSchedule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { shoot, posting_date: posting } = invoice;
  async function cancel() {
    if (busy) return;
    setBusy(true);
    try {
      if (await action("/invoices/" + invoice.id + "/cancel", { releaseSchedule }, "POST",
        "Invoice cancelled", setError)) onClose();
    } finally {
      setBusy(false);
    }
  }
  return <Modal title="Cancel invoice?" pending={busy} onClose={busy ? () => {} : onClose}>
    <div className="status-dialog-body">
      <p className="status-dialog-summary">{invoice.client} · {invoice.id} · {money(invoice.amount, currency)}</p>
      <p>The invoice will stay in Studio. The client link will show “Cancelled” without payment instructions. You can’t undo this.</p>
      {(shoot || posting) && <label className="checkbox-field">
        <input type="checkbox" checked={releaseSchedule} disabled={busy} onChange={(e) => setReleaseSchedule(e.target.checked)} />
        <span>
          {shoot && <>Release the shoot on {dateLabel(shoot.date)} at {shoot.start}</>}
          {posting && <>{shoot ? " and remove" : "Remove"} the posting deadline on {dateLabel(posting)}</>}
        </span>
      </label>}
      {(error || hasPayments) && <p className="error" role="alert">{error || "A payment was recorded. This invoice can’t be cancelled."}</p>}
      <div className="button-row">
        <Button secondary disabled={busy} onClick={onClose}>Keep invoice</Button>
        <Button disabled={busy || hasPayments} onClick={cancel}>{busy ? "Cancelling…" : "Cancel invoice"}</Button>
      </div>
    </div>
  </Modal>;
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
