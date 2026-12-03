ALTER TABLE bookings ADD COLUMN transport_fee INTEGER CHECK (transport_fee >= 0);
