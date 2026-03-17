-- TG Max Post Transfer — Database Schema
-- Uses separate schema 'migrator' with dedicated PG user

-- User setup (run as superuser)
-- CREATE USER migrator_app WITH PASSWORD '...';
-- CREATE SCHEMA migrator;
-- GRANT USAGE, CREATE ON SCHEMA migrator TO migrator_app;

CREATE TABLE migrator.users (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT,
  balance_rub NUMERIC(10,2) DEFAULT 0,
  free_posts_used INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.bot_channels (
  id SERIAL PRIMARY KEY,
  telegram_channel_id BIGINT UNIQUE NOT NULL,
  telegram_channel_title TEXT,
  telegram_channel_username TEXT,
  has_protected_content BOOLEAN DEFAULT false,
  added_by_user_id INT REFERENCES migrator.users(id),
  post_count INT,
  last_scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.migrations (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  tg_channel_id BIGINT NOT NULL,
  tg_channel_title TEXT,
  max_channel_id BIGINT NOT NULL,
  max_channel_title TEXT,
  total_posts INT NOT NULL,
  selected_posts INT NOT NULL,
  migrated_posts INT DEFAULT 0,
  skipped_posts INT DEFAULT 0,
  last_migrated_tg_message_id BIGINT,
  status TEXT DEFAULT 'pending',
  price_rub NUMERIC(10,2) NOT NULL,
  promo_code TEXT,
  discount_percent INT DEFAULT 0,
  paid_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error TEXT,
  stats_text INT DEFAULT 0,
  stats_photo INT DEFAULT 0,
  stats_video INT DEFAULT 0,
  stats_document INT DEFAULT 0,
  stats_audio INT DEFAULT 0,
  stats_skipped_large INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Prevent duplicate active migrations
CREATE UNIQUE INDEX idx_unique_active_migration
  ON migrator.migrations(user_id, tg_channel_id, max_channel_id)
  WHERE status NOT IN ('completed', 'failed');

CREATE TABLE migrator.payments (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  migration_id INT REFERENCES migrator.migrations(id),
  type TEXT DEFAULT 'migration',
  amount_rub NUMERIC(10,2) NOT NULL,
  robokassa_inv_id INT UNIQUE,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.autopost_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES migrator.users(id),
  tg_channel_id BIGINT NOT NULL,
  max_channel_id BIGINT NOT NULL,
  active BOOLEAN DEFAULT true,
  posts_forwarded INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE migrator.promo_codes (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_percent INT NOT NULL,
  max_uses INT,
  used_count INT DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_migrations_user_id ON migrator.migrations(user_id);
CREATE INDEX idx_migrations_status ON migrator.migrations(status);
CREATE INDEX idx_payments_migration_id ON migrator.payments(migration_id);
CREATE INDEX idx_payments_robokassa_inv_id ON migrator.payments(robokassa_inv_id);
CREATE INDEX idx_autopost_active ON migrator.autopost_subscriptions(tg_channel_id) WHERE active = true;

-- Grant permissions (run as superuser)
-- GRANT ALL ON ALL TABLES IN SCHEMA migrator TO migrator_app;
-- GRANT USAGE ON ALL SEQUENCES IN SCHEMA migrator TO migrator_app;
