ALTER TABLE invoices ADD COLUMN transport_fee INTEGER CHECK (transport_fee >= 0);

UPDATE invoices SET transport_fee = (
  SELECT b.transport_fee FROM bookings b
  WHERE b.id=invoices.booking_id AND invoices.amount=b.price+b.transport_fee
    AND invoices.description=b.service_name
)
WHERE booking_id IS NOT NULL;
