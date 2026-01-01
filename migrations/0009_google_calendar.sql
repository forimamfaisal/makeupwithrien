CREATE TABLE IF NOT EXISTS google_calendar_busy (
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL CHECK (end_ms > start_ms),
  PRIMARY KEY (start_ms, end_ms)
);

CREATE TABLE IF NOT EXISTS google_calendar_events (
  booking_id TEXT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  google_event_id TEXT NOT NULL,
  calendar_sequence INTEGER NOT NULL
);
