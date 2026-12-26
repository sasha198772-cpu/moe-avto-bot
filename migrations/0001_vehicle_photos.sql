CREATE TABLE IF NOT EXISTS vehicle_photos (
  vehicle_id INTEGER PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vehicle_photos_telegram_id
ON vehicle_photos(telegram_id);
