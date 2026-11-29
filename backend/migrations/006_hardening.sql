-- Security hardening (audit AUTH-01, DB-01).
-- Bumping token_version signs the user out everywhere (password change, "sign out of all devices").
ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0;

-- Indexes for lookups that scanned whole tables.
CREATE INDEX barbers_shop_idx ON barbers (shop_id) WHERE status = 'active';
CREATE INDEX barbers_user_idx ON barbers (user_id);
CREATE INDEX services_shop_idx ON services (shop_id) WHERE active;
CREATE INDEX working_hours_barber_idx ON working_hours (barber_id, weekday);
CREATE INDEX reviews_barber_idx ON reviews (barber_id, created_at DESC) WHERE status = 'visible';
CREATE INDEX shops_owner_idx ON shops (owner_id);
CREATE INDEX bookings_shop_idx ON bookings (shop_id, starts_at DESC);
CREATE INDEX bookings_hold_idx ON bookings (hold_expires_at) WHERE status = 'pending_payment';
