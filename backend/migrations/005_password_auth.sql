ALTER TABLE users
  ADD COLUMN password_hash TEXT,
  ADD COLUMN failed_logins INT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until TIMESTAMPTZ;
