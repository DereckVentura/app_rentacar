WITH readings AS (
  SELECT vehicle_id, MAX(reading) AS latest
  FROM (
    SELECT vehicle_id, km_out AS reading FROM reservations
    UNION ALL
    SELECT vehicle_id, km_in AS reading FROM reservations
  )
  WHERE reading >= 0
  GROUP BY vehicle_id
)
UPDATE vehicles
SET data = json_set(data, '$.kilometraje', readings.latest)
FROM readings
WHERE vehicles.id = readings.vehicle_id
  AND readings.latest > COALESCE(CAST(json_extract(data, '$.kilometraje') AS INTEGER), -1);
--> statement-breakpoint
CREATE TRIGGER reservation_vehicle_mileage
AFTER UPDATE OF km_out, km_in ON reservations
WHEN (NEW.km_out IS NOT OLD.km_out AND NEW.km_out IS NOT NULL)
  OR (NEW.km_in IS NOT OLD.km_in AND NEW.km_in IS NOT NULL)
BEGIN
  UPDATE vehicles
  SET data = json_set(data, '$.kilometraje',
    CASE WHEN NEW.km_in IS NOT OLD.km_in AND NEW.km_in IS NOT NULL
      THEN NEW.km_in ELSE NEW.km_out END)
  WHERE id = NEW.vehicle_id AND json_extract(data, '$.eliminado') IS NOT 1
    AND (CASE WHEN NEW.km_in IS NOT OLD.km_in AND NEW.km_in IS NOT NULL
      THEN NEW.km_in ELSE NEW.km_out END) >
      MAX(COALESCE(CAST(json_extract(data, '$.kilometraje') AS INTEGER), -1), COALESCE(OLD.km_out, -1));
  SELECT CASE WHEN changes() = 0 THEN RAISE(ABORT, 'AUTORENT_MILEAGE_NOT_INCREASED') END;
END;
