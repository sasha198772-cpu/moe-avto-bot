-- Independent oil tracking for engine and transmission. Safe to apply more than once.
CREATE TABLE IF NOT EXISTS oil_change_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  vehicle_id INTEGER NOT NULL,
  oil_type TEXT NOT NULL CHECK (oil_type IN ('engine', 'transmission')),
  last_change_date TEXT NOT NULL,
  last_change_mileage INTEGER NOT NULL CHECK (last_change_mileage >= 0),
  interval_km INTEGER NOT NULL CHECK (interval_km BETWEEN 1000 AND 50000),
  notes TEXT NOT NULL DEFAULT '',
  notified INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (telegram_id, vehicle_id, oil_type)
);

CREATE INDEX IF NOT EXISTS idx_oil_change_settings_vehicle
ON oil_change_settings (telegram_id, vehicle_id, oil_type);

-- Preserve existing engine-oil settings when upgrading from the single-oil model.
INSERT OR IGNORE INTO oil_change_settings
  (telegram_id, vehicle_id, oil_type, last_change_date, last_change_mileage, interval_km, notes, notified)
SELECT
  v.telegram_id,
  v.id,
  'engine',
  COALESCE(
    (SELECT m.service_date FROM maintenance m
     WHERE m.telegram_id = v.telegram_id AND m.vehicle_id = v.id
       AND (m.service_name LIKE '%масл%' OR m.service_name LIKE '%oil%')
     ORDER BY m.id DESC LIMIT 1),
    strftime('%d.%m.%Y', 'now')
  ),
  v.oil_change_mileage,
  v.oil_change_interval_km,
  COALESCE(
    (SELECT m.notes FROM maintenance m
     WHERE m.telegram_id = v.telegram_id AND m.vehicle_id = v.id
       AND (m.service_name LIKE '%масл%' OR m.service_name LIKE '%oil%')
     ORDER BY m.id DESC LIMIT 1),
    ''
  ),
  COALESCE(v.oil_change_notified, 0)
FROM vehicles v
WHERE v.oil_change_mileage IS NOT NULL
  AND v.oil_change_interval_km IS NOT NULL;
