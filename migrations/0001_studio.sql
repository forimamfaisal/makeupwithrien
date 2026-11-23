CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE services (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, active INTEGER DEFAULT 1);
CREATE TABLE bookings (id TEXT PRIMARY KEY, service_id INTEGER REFERENCES services(id), service_name TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, token TEXT NOT NULL);
CREATE TABLE invoices (id TEXT PRIMARY KEY, booking_id TEXT UNIQUE REFERENCES bookings(id), client TEXT NOT NULL, email TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL, due TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, phone TEXT NOT NULL DEFAULT '', token TEXT, shared_at TEXT, bank_details TEXT NOT NULL DEFAULT '');
CREATE TABLE blocked_dates (date TEXT PRIMARY KEY);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL, is_tester INTEGER NOT NULL DEFAULT 0);
CREATE TABLE payments (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id), amount INTEGER NOT NULL, date TEXT NOT NULL, voided_at TEXT, void_reason TEXT);
CREATE TABLE expenses (id TEXT PRIMARY KEY, description TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL);

CREATE INDEX bookings_date_time ON bookings(date, time);
CREATE UNIQUE INDEX bookings_token ON bookings(token);
CREATE INDEX bookings_pending_created ON bookings(created_at) WHERE status='pending';
CREATE UNIQUE INDEX invoices_token ON invoices(token);
CREATE INDEX sessions_expires ON sessions(expires);
CREATE INDEX payments_invoice ON payments(invoice_id);

INSERT INTO settings VALUES
  ('businessName', '"Makeup with Rien"'),
  ('tagline', '"Your moment, beautifully made."'),
  ('location', '"By appointment · Studio & on-location"'),
  ('currency', '"IDR"'),
  ('timezone', '"Asia/Makassar"'),
  ('phone', '""'),
  ('email', '""'),
  ('bankDetails', '""'),
  ('hoursStart', '"09:00"'),
  ('hoursEnd', '"17:00"'),
  ('openDays', '[1,2,3,4,5,6]'),
  ('bufferMinutes', '15'),
  ('bookingNote', '"Sample services and prices. Customize these in Studio settings before sharing with clients."');

INSERT INTO services (name, category, description, price, duration) VALUES
  ('Signature soft glam', 'Occasion', 'A luminous complexion, softly defined eyes, and a look that feels like you. For celebrations, dinners, and everything in between.', 650000, 90),
  ('The bridal experience', 'Bridal', 'Thoughtful, long-wearing bridal artistry for your most meaningful day. Includes a consultation and premium lashes.', 2500000, 180),
  ('Graduation glow', 'Occasion', 'Camera-ready, fresh-faced makeup to celebrate your next chapter. Includes lashes and a finishing touch-up kit.', 550000, 90),
  ('Everyday elegance', 'Everyday', 'A polished, natural finish that enhances your features. Lightweight skin, a little definition, and effortless confidence.', 400000, 60);
