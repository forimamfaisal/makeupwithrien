CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE services (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, active INTEGER DEFAULT 1);
CREATE TABLE bookings (id TEXT PRIMARY KEY, service_id INTEGER REFERENCES services(id), service_name TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, token TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', party_size INTEGER NOT NULL DEFAULT 1, ready_by TEXT NOT NULL DEFAULT '');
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
  ('phone', '"081779902804"'),
  ('email', '""'),
  ('bankDetails', '"BCA\nNama pemilik: RIENDIA\nNomor rekening: 081289041956"'),
  ('hoursStart', '"04:00"'),
  ('hoursEnd', '"20:00"'),
  ('openDays', '[0,1,2,3,4,5,6]'),
  ('bufferMinutes', '15'),
  ('bookingNote', '"DP 50% untuk mengamankan tanggal setelah konfirmasi studio. Pelunasan maksimal H-7; pemesanan kurang dari H-7 wajib lunas. Transport belum termasuk. Baca ketentuan pembatalan dan persiapan dalam pricelist."');

INSERT INTO services (name, category, description, price, duration) VALUES
  ('The Bride — Makeup only', 'The Bride', 'Bridal makeup. Accessories, attire, melati and soft lenses are not included. Approx. two hours per person. Transport is quoted separately.', 1600000, 120),
  ('The Bride — Makeup only + retouch', 'The Bride', 'Bridal makeup. Accessories, attire, melati and soft lenses are not included. Retouch up to three hours after makeup application. Transport is quoted separately.', 2200000, 300),
  ('Engagement & Family — Makeup only', 'Engagement & Family', 'For engagement, mother of the bride and sister of the bride. Approx. two hours per person. Transport is quoted separately.', 700000, 120),
  ('Engagement & Family — Makeup only + retouch', 'Engagement & Family', 'For engagement, mother of the bride and sister of the bride. Retouch up to three hours after makeup application. Transport is quoted separately.', 1050000, 300),
  ('Engagement & Family — Makeup + hairdo/hijabdo', 'Engagement & Family', 'For engagement, mother of the bride and sister of the bride. Approx. two hours per person. Transport is quoted separately.', 1000000, 120),
  ('Engagement & Family — Makeup + hairdo/hijabdo + retouch', 'Engagement & Family', 'For engagement, mother of the bride and sister of the bride. Retouch up to three hours after makeup application. Transport is quoted separately.', 1650000, 300),
  ('The Graduate — Makeup only', 'The Graduate', 'The Graduate package from the graduation pricelist. Approx. two hours per person. Transport is quoted separately.', 600000, 120),
  ('The Graduate — Makeup only + retouch', 'The Graduate', 'The Graduate package from the graduation pricelist. Retouch up to three hours after makeup application. Transport is quoted separately.', 900000, 300),
  ('The Graduate — Makeup + hairdo/hijabdo', 'The Graduate', 'The Graduate package from the graduation pricelist. Approx. two hours per person. Transport is quoted separately.', 900000, 120),
  ('The Graduate — Makeup + hairdo/hijabdo + retouch', 'The Graduate', 'The Graduate package from the graduation pricelist. Retouch up to three hours after makeup application. Transport is quoted separately.', 1500000, 300),
  ('The Companion — Makeup only', 'The Companion', 'The Companion package from the graduation pricelist. Approx. two hours per person. Transport is quoted separately.', 500000, 120),
  ('The Companion — Makeup only + retouch', 'The Companion', 'The Companion package from the graduation pricelist. Retouch up to three hours after makeup application. Transport is quoted separately.', 800000, 300),
  ('The Companion — Makeup + hairdo/hijabdo', 'The Companion', 'The Companion package from the graduation pricelist. Approx. two hours per person. Transport is quoted separately.', 750000, 120),
  ('The Companion — Makeup + hairdo/hijabdo + retouch', 'The Companion', 'The Companion package from the graduation pricelist. Retouch up to three hours after makeup application. Transport is quoted separately.', 1300000, 300),
  ('The Guest — Makeup only', 'The Guest', 'For bridesmaids, wedding guests, prom, parties, events, MC and concerts. Approx. two hours per person. Transport is quoted separately.', 500000, 120),
  ('The Guest — Makeup only + retouch', 'The Guest', 'For bridesmaids, wedding guests, prom, parties, events, MC and concerts. Retouch up to three hours after makeup application. Transport is quoted separately.', 800000, 300),
  ('The Guest — Makeup + hairdo/hijabdo', 'The Guest', 'For bridesmaids, wedding guests, prom, parties, events, MC and concerts. Approx. two hours per person. Transport is quoted separately.', 750000, 120),
  ('The Guest — Makeup + hairdo/hijabdo + retouch', 'The Guest', 'For bridesmaids, wedding guests, prom, parties, events, MC and concerts. Retouch up to three hours after makeup application. Transport is quoted separately.', 1300000, 300),
  ('The Moments — Makeup only', 'The Moments', 'For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots. Approx. two hours per person. Transport is quoted separately.', 600000, 120),
  ('The Moments — Makeup only + retouch', 'The Moments', 'For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots. Retouch up to three hours after makeup application. Transport is quoted separately.', 900000, 300),
  ('The Moments — Makeup + hairdo/hijabdo', 'The Moments', 'For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots. Approx. two hours per person. Transport is quoted separately.', 900000, 120),
  ('The Moments — Makeup + hairdo/hijabdo + retouch', 'The Moments', 'For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots. Retouch up to three hours after makeup application. Transport is quoted separately.', 1500000, 300);
