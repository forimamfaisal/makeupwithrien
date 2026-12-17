ALTER TABLE invoices ADD COLUMN collaboration TEXT;
ALTER TABLE invoices ADD COLUMN posting_date TEXT;
ALTER TABLE invoices ADD COLUMN shoot_date TEXT;
ALTER TABLE invoices ADD COLUMN shoot_time TEXT;
ALTER TABLE invoices ADD COLUMN shoot_duration INTEGER;
CREATE INDEX invoices_shoot_date ON invoices(shoot_date) WHERE shoot_date IS NOT NULL;

CREATE VIEW reserved_slots AS
  SELECT id, date, time, duration FROM bookings WHERE status IN ('confirmed','completed')
  UNION ALL
  SELECT id, shoot_date, shoot_time, shoot_duration FROM invoices WHERE shoot_date IS NOT NULL;
