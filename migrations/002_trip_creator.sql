ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;

UPDATE trips AS t
SET created_by_user_id = (
  SELECT m.user_id
  FROM members AS m
  WHERE m.trip_id = t.id
    AND m.user_id IS NOT NULL
  ORDER BY m.created_at, m.id
  LIMIT 1
)
WHERE t.created_by_user_id IS NULL;
