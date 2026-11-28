CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE CHECK (phone ~ '^\+20(10|11|12|15)[0-9]{8}$'),
  name TEXT,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client','barber','owner','admin')),
  language TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar','en')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE otp_codes (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX otp_codes_phone_idx ON otp_codes (phone, created_at DESC);

CREATE TABLE shops (
  id BIGSERIAL PRIMARY KEY,
  owner_id BIGINT NOT NULL REFERENCES users(id),
  name_ar TEXT NOT NULL,
  name_en TEXT,
  address TEXT,
  city TEXT,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  phone TEXT,
  opening_hours JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  avg_rating NUMERIC(3,2),
  review_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX shops_geo_idx ON shops (lat, lng) WHERE status = 'active';

CREATE TABLE barbers (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  bio TEXT,
  commission_pct INT NOT NULL DEFAULT 60 CHECK (commission_pct BETWEEN 0 AND 100),
  avg_rating NUMERIC(3,2),
  review_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  UNIQUE (user_id, shop_id)
);

CREATE TABLE services (
  id BIGSERIAL PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  name_ar TEXT NOT NULL,
  name_en TEXT,
  duration_min INT NOT NULL CHECK (duration_min BETWEEN 5 AND 480),
  price_piasters INT NOT NULL CHECK (price_piasters >= 0),
  active BOOLEAN NOT NULL DEFAULT true
);

-- weekday: 0 = Sunday ... 6 = Saturday, times are local Cairo time
CREATE TABLE working_hours (
  id BIGSERIAL PRIMARY KEY,
  barber_id BIGINT NOT NULL REFERENCES barbers(id),
  weekday INT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  CHECK (end_time > start_time)
);

CREATE TABLE bookings (
  id BIGSERIAL PRIMARY KEY,
  client_id BIGINT NOT NULL REFERENCES users(id),
  barber_id BIGINT NOT NULL REFERENCES barbers(id),
  shop_id BIGINT NOT NULL REFERENCES shops(id),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','in_service','completed','cancelled','no_show')),
  total_piasters INT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- a barber can never have two overlapping active bookings, even under concurrent requests
  CONSTRAINT no_overlap EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('booked','in_service'))
);
CREATE INDEX bookings_client_idx ON bookings (client_id, starts_at DESC);
CREATE INDEX bookings_barber_idx ON bookings (barber_id, starts_at);

CREATE TABLE booking_services (
  booking_id BIGINT NOT NULL REFERENCES bookings(id),
  service_id BIGINT NOT NULL REFERENCES services(id),
  price_piasters INT NOT NULL,
  PRIMARY KEY (booking_id, service_id)
);

CREATE TABLE reviews (
  id BIGSERIAL PRIMARY KEY,
  booking_id BIGINT NOT NULL UNIQUE REFERENCES bookings(id),
  barber_id BIGINT NOT NULL REFERENCES barbers(id),
  client_id BIGINT NOT NULL REFERENCES users(id),
  stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_id BIGINT REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id BIGINT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
