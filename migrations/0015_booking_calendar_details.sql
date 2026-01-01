DROP TRIGGER IF EXISTS bookings_calendar_revision;

CREATE TRIGGER bookings_calendar_revision_v2
AFTER UPDATE OF date, time, duration, service_name, name, notes, status, address, patokan, maps_url, party_size, ready_by ON bookings
WHEN OLD.date IS NOT NEW.date OR OLD.time IS NOT NEW.time OR OLD.duration IS NOT NEW.duration
  OR OLD.service_name IS NOT NEW.service_name OR OLD.name IS NOT NEW.name
  OR OLD.notes IS NOT NEW.notes OR OLD.status IS NOT NEW.status
  OR OLD.address IS NOT NEW.address OR OLD.patokan IS NOT NEW.patokan OR OLD.maps_url IS NOT NEW.maps_url
  OR OLD.party_size IS NOT NEW.party_size OR OLD.ready_by IS NOT NEW.ready_by
BEGIN
  UPDATE bookings SET calendar_sequence=calendar_sequence+1, calendar_modified_at=CURRENT_TIMESTAMP WHERE id=NEW.id;
END;

UPDATE bookings SET calendar_sequence=calendar_sequence+1, calendar_modified_at=CURRENT_TIMESTAMP;
