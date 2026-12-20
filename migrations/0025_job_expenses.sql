ALTER TABLE expenses ADD COLUMN invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL;
CREATE INDEX expenses_invoice ON expenses(invoice_id);
