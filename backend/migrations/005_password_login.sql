-- Password sign-in (phone + password) alongside the SMS code flow.
-- password_hash is "scrypt$<salt hex>$<hash hex>"; NULL means the account was made by SMS code and has no password yet.
ALTER TABLE users ADD COLUMN password_hash TEXT;

-- Failed password attempts, used to slow down guessing per phone number.
CREATE TABLE login_failures (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_failures_phone_idx ON login_failures (phone, created_at DESC);
