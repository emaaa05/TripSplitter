CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  email TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  currency TEXT NOT NULL CHECK (currency IN ('ARS', 'USD', 'EUR')),
  invite_code TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  user_id TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (trip_id, name)
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  concept TEXT NOT NULL CHECK (length(concept) BETWEEN 1 AND 100),
  original_amount_cents BIGINT NOT NULL CHECK (original_amount_cents > 0),
  original_currency TEXT NOT NULL CHECK (original_currency IN ('ARS', 'USD', 'EUR')),
  exchange_rate_micros BIGINT NOT NULL CHECK (exchange_rate_micros > 0),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  payer_id TEXT NOT NULL REFERENCES members(id),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_shares (
  expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  PRIMARY KEY (expense_id, member_id)
);

UPDATE trips
SET invite_code = upper(substr(translate(gen_random_uuid()::text, '-', ''), 1, 32))
WHERE invite_code IS NULL OR length(invite_code) != 32;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_invite_code ON trips(invite_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_trip_user ON members(trip_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_members_user_id ON members(user_id);
