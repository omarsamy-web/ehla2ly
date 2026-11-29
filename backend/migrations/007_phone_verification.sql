-- Phone ownership proof. Set when the user passes an SMS code. Password sign-ups start unverified.
ALTER TABLE users ADD COLUMN phone_verified_at TIMESTAMPTZ;
-- Anyone who already signed in with an SMS code has proven the number.
UPDATE users SET phone_verified_at = created_at WHERE password_hash IS NULL;
