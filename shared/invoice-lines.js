export function invoiceTotal(base, breakdown) {
  if (!breakdown) return base;
  return base + breakdown.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    + breakdown.transport - breakdown.discount;
}

export function invoiceLines(invoice) {
  const { breakdown, collaboration, description, amount, transport_fee } = invoice;
  if (collaboration) return collaboration.items;
  const transport = breakdown?.transport ?? transport_fee ?? 0;
  const lines = [{ description, amount: breakdown?.base ?? amount - transport }];
  for (const item of breakdown?.items || [])
    lines.push({ description: `${item.description} × ${item.quantity}`, amount: item.price * item.quantity });
  if (transport) lines.push({ description: "Transport fee", amount: transport, label: true });
  if (breakdown?.discount) lines.push({ description: "Discount", amount: -breakdown.discount, label: true });
  return lines;
}
