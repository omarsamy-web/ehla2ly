-- Loyalty: per-shop opt-in, N counted visits earn one free visit
CREATE TABLE loyalty_programs (
  shop_id BIGINT PRIMARY KEY REFERENCES shops(id),
  enabled BOOLEAN NOT NULL DEFAULT false,
  visits_required INT NOT NULL DEFAULT 10 CHECK (visits_required BETWEEN 2 AND 50),
  voucher_valid_days INT NOT NULL DEFAULT 60 CHECK (voucher_valid_days BETWEEN 7 AND 365),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE loyalty_accounts (
  client_id BIGINT NOT NULL REFERENCES users(id),
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  counted_visits INT NOT NULL DEFAULT 0,      -- progress toward the next voucher
  total_counted INT NOT NULL DEFAULT 0,
  vouchers_earned INT NOT NULL DEFAULT 0,
  PRIMARY KEY (client_id, shop_id)
);

CREATE TABLE vouchers (
  id BIGSERIAL PRIMARY KEY,
  client_id BIGINT NOT NULL REFERENCES users(id),
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','used')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_on_booking_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vouchers_client_idx ON vouchers (client_id, shop_id);

ALTER TABLE bookings
  ADD COLUMN started_at TIMESTAMPTZ,              -- set when the barber starts the visit
  ADD COLUMN client_confirmed_at TIMESTAMPTZ,     -- client confirms a completed visit (counts for loyalty)
  ADD COLUMN voucher_id BIGINT REFERENCES vouchers(id);
CREATE UNIQUE INDEX bookings_voucher_active_idx ON bookings (voucher_id) WHERE voucher_id IS NOT NULL AND status <> 'cancelled';

-- KPIs: a definition picks a metric from a fixed list; an assignment sets a target for one barber and period
CREATE TABLE kpi_definitions (
  id BIGSERIAL PRIMARY KEY,
  metric TEXT NOT NULL CHECK (metric IN ('completed_visits','avg_rating','on_time_rate','no_show_rate','repeat_client_rate','revenue')),
  name_ar TEXT NOT NULL,
  name_en TEXT,
  comparison TEXT NOT NULL CHECK (comparison IN ('at_least','at_most')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE kpi_assignments (
  id BIGSERIAL PRIMARY KEY,
  kpi_id BIGINT NOT NULL REFERENCES kpi_definitions(id),
  barber_id BIGINT NOT NULL REFERENCES barbers(id),
  target_value NUMERIC NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  assigned_by BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (kpi_id, barber_id, period_start, period_end)
);
