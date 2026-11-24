CREATE TABLE IF NOT EXISTS booking_change_requests (
  id TEXT PRIMARY KEY NOT NULL,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  kind TEXT NOT NULL CHECK (kind IN ('reschedule', 'cancel')),
  proposed_date TEXT,
  proposed_time TEXT,
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'closed'))
);

CREATE UNIQUE INDEX IF NOT EXISTS booking_change_requests_pending
  ON booking_change_requests(booking_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS booking_change_requests_booking
  ON booking_change_requests(booking_id);

CREATE TRIGGER IF NOT EXISTS apply_booking_change_request
AFTER UPDATE OF status ON booking_change_requests
WHEN OLD.status='pending' AND NEW.status='approved'
BEGIN
  UPDATE bookings
    SET date=COALESCE(NEW.proposed_date, date),
        time=COALESCE(NEW.proposed_time, time),
        status=CASE WHEN NEW.kind='cancel' THEN 'cancelled' ELSE status END
    WHERE id=NEW.booking_id;
END;

CREATE TRIGGER IF NOT EXISTS close_booking_change_request
AFTER UPDATE OF status ON bookings
WHEN NEW.status IN ('cancelled', 'completed') AND NEW.status != OLD.status
BEGIN
  UPDATE booking_change_requests SET status='closed'
    WHERE booking_id=NEW.id AND status='pending';
END;
