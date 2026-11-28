ALTER TABLE shops ADD COLUMN featured_until TIMESTAMPTZ;
CREATE INDEX shops_city_idx ON shops (city) WHERE status = 'active';

-- Shop subscriptions. Money is collected outside the app for now and recorded by the admin.
CREATE TABLE subscription_plans (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  price_piasters INT NOT NULL CHECK (price_piasters >= 0),   -- per month
  max_barbers INT CHECK (max_barbers IS NULL OR max_barbers > 0),
  featured_included BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE shop_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  plan_id BIGINT NOT NULL REFERENCES subscription_plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  paid_reference TEXT,
  created_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX shop_subscriptions_shop_idx ON shop_subscriptions (shop_id, ends_at DESC);

-- Referrals and credit. The ledger is the source of truth: balance = sum of entries.
ALTER TABLE users ADD COLUMN referral_code TEXT UNIQUE;
CREATE TABLE referrals (
  id BIGSERIAL PRIMARY KEY,
  referrer_id BIGINT NOT NULL REFERENCES users(id),
  referred_id BIGINT NOT NULL UNIQUE REFERENCES users(id),   -- a person can be referred once
  awarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (referrer_id <> referred_id)
);
CREATE TABLE credit_ledger (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  amount_piasters INT NOT NULL CHECK (amount_piasters <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('referral_given','referral_received','used','returned','admin_adjustment')),
  booking_id BIGINT REFERENCES bookings(id),
  referral_id BIGINT REFERENCES referrals(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX credit_ledger_user_idx ON credit_ledger (user_id);
CREATE UNIQUE INDEX credit_ledger_booking_reason_idx ON credit_ledger (booking_id, reason) WHERE booking_id IS NOT NULL;
CREATE UNIQUE INDEX credit_ledger_referral_user_idx ON credit_ledger (referral_id, user_id) WHERE referral_id IS NOT NULL;
ALTER TABLE bookings ADD COLUMN credit_piasters INT NOT NULL DEFAULT 0;
