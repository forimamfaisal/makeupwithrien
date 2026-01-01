CREATE TABLE IF NOT EXISTS google_calendar_deletions (
  booking_id TEXT PRIMARY KEY,
  calendar_id TEXT NOT NULL,
  google_event_id TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS booking_delete_dependents
BEFORE DELETE ON bookings
BEGIN
  INSERT INTO google_calendar_deletions (booking_id, calendar_id, google_event_id)
    SELECT OLD.id, settings.value, google_event_id
    FROM google_calendar_events JOIN settings ON settings.key='auth_google_calendar_id'
    WHERE booking_id=OLD.id;
  DELETE FROM payments WHERE invoice_id IN (SELECT id FROM invoices WHERE booking_id=OLD.id);
  DELETE FROM invoices WHERE booking_id=OLD.id;
  DELETE FROM booking_change_requests WHERE booking_id=OLD.id;
END;
