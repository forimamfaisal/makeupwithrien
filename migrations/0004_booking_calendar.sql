ALTER TABLE bookings ADD COLUMN calendar_sequence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN calendar_modified_at TEXT;

CREATE TRIGGER bookings_calendar_revision
AFTER UPDATE OF date, time, duration, service_name, name, notes, status, address, patokan, maps_url ON bookings
WHEN OLD.date IS NOT NEW.date OR OLD.time IS NOT NEW.time OR OLD.duration IS NOT NEW.duration
  OR OLD.service_name IS NOT NEW.service_name OR OLD.name IS NOT NEW.name
  OR OLD.notes IS NOT NEW.notes OR OLD.status IS NOT NEW.status
  OR OLD.address IS NOT NEW.address OR OLD.patokan IS NOT NEW.patokan OR OLD.maps_url IS NOT NEW.maps_url
BEGIN
  UPDATE bookings SET calendar_sequence=calendar_sequence+1, calendar_modified_at=CURRENT_TIMESTAMP WHERE id=NEW.id;
END;

CREATE TRIGGER timezone_calendar_revision
AFTER UPDATE OF value ON settings
WHEN NEW.key='timezone' AND OLD.value IS NOT NEW.value
BEGIN
  UPDATE bookings SET calendar_sequence=calendar_sequence+1, calendar_modified_at=CURRENT_TIMESTAMP;
END;
