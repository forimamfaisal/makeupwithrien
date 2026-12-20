import React from "react";
import { Field } from "./ui-shared.jsx";
import { balanceDeadline } from "../shared/money-alerts.js";

export function PaymentTerms({ date, today, due, mode, onChange, disabled }) {
  const fullOnly = (date && balanceDeadline(date) <= today) || (due && due <= today);
  return <Field label="Payment terms">
    <select value={fullOnly ? "full" : mode} disabled={disabled || fullOnly} onChange={e => onChange(e.target.value)}>
      <option value="deposit">50% deposit</option>
      <option value="full">Full payment</option>
    </select>
    {fullOnly && <small>{date ? "Full payment is required from H-7." : "The balance is already due."}</small>}
  </Field>;
}
