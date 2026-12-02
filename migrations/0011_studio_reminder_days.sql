CREATE TABLE IF NOT EXISTS studio_reminder_days (
  device_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (device_hash, day)
);
