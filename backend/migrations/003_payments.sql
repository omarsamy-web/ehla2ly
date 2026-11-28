-- Bookings can now wait for an online payment while holding the slot.
ALTER TABLE bookings DROP CONSTRAINT no_overlap;
ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
ALTER TABLE bookings DROP CONSTRAINT bookings_payment_method_check;
ALTER TABLE bookings
  ADD CONSTRAINT bookings_status_check CHECK (status IN ('pending_payment','booked','in_service','completed','cancelled','no_show')),
  ADD CONSTRAINT bookings_payment_method_check CHECK (payment_method IN ('cash','online')),
  ADD CONSTRAINT no_overlap EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('pending_payment','booked','in_service'));
ALTER TABLE bookings
  ADD COLUMN hold_expires_at TIMESTAMPTZ,            -- unpaid online bookings release the slot after this
  ADD COLUMN discount_piasters INT NOT NULL DEFAULT 0,
  ADD COLUMN promo_code_id BIGINT,
  ADD COLUMN payout_id BIGINT;

CREATE TABLE promo_codes (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (code = upper(code)),
  kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value INT NOT NULL CHECK (value > 0),               -- percent (1 to 100) or piasters
  shop_id BIGINT REFERENCES shops(id),                -- null = valid at every shop
  max_uses INT CHECK (max_uses IS NULL OR max_uses > 0),
  used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  valid_from TIMESTAMPTZ,
  valid_to TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kind <> 'percent' OR value <= 100)
);
-- one use per client; deleted again when the booking is cancelled or expires
CREATE TABLE promo_redemptions (
  promo_id BIGINT NOT NULL REFERENCES promo_codes(id),
  client_id BIGINT NOT NULL REFERENCES users(id),
  booking_id BIGINT NOT NULL REFERENCES bookings(id),
  PRIMARY KEY (promo_id, client_id)
);
CREATE INDEX promo_redemptions_booking_idx ON promo_redemptions (booking_id);

CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  booking_id BIGINT NOT NULL REFERENCES bookings(id),
  provider TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'any',
  amount_piasters INT NOT NULL CHECK (amount_piasters > 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  provider_ref TEXT,
  payment_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  needs_refund BOOLEAN NOT NULL DEFAULT false,         -- paid, but the booking was cancelled or had expired
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX payments_provider_ref_idx ON payments (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX payments_booking_idx ON payments (booking_id);

-- Money owed to a shop for online-paid completed visits (cash is collected by the shop itself)
CREATE TABLE payouts (
  id BIGSERIAL PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  gross_piasters INT NOT NULL,
  fee_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  fee_piasters INT NOT NULL,
  net_piasters INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  reference TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE bookings ADD CONSTRAINT bookings_payout_fk FOREIGN KEY (payout_id) REFERENCES payouts(id);

CREATE TABLE favourites (
  client_id BIGINT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('shop','barber')),
  target_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, kind, target_id)
);
