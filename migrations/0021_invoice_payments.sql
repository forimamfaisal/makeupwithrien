ALTER TABLE invoices ADD COLUMN payment_mode TEXT CHECK(payment_mode IN ('deposit','full'));
ALTER TABLE invoices ADD COLUMN breakdown TEXT CHECK(json_valid(breakdown) OR breakdown IS NULL);

CREATE TABLE invoice_proofs (
  invoice_id TEXT PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  image BLOB NOT NULL,
  reported_amount INTEGER NOT NULL,
  reported_date TEXT NOT NULL,
  previous_paid INTEGER NOT NULL,
  previous_total INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A proof is only valid against the balance the client saw before uploading.
CREATE TRIGGER clear_invoice_proof AFTER UPDATE OF paid,amount,deleted_at,cancelled_at ON invoices
WHEN NEW.paid != OLD.paid OR NEW.amount != OLD.amount OR NEW.deleted_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL
BEGIN
  DELETE FROM invoice_proofs WHERE invoice_id=NEW.id;
END;
CREATE TRIGGER clear_cancelled_booking_proof AFTER UPDATE OF status ON bookings
WHEN NEW.status='cancelled'
BEGIN
  DELETE FROM invoice_proofs WHERE invoice_id IN (SELECT id FROM invoices WHERE booking_id=NEW.id);
END;
