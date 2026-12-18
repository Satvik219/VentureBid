ALTER TABLE proxy_bids ADD COLUMN increment_paise BIGINT CHECK (increment_paise > 0);

CREATE TABLE watchlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  startup_id UUID REFERENCES startups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls(startup_id, campaign_id) = 1)
);
CREATE UNIQUE INDEX watchlist_items_user_id_startup_id_key ON watchlist_items(user_id, startup_id);
CREATE UNIQUE INDEX watchlist_items_user_id_campaign_id_key ON watchlist_items(user_id, campaign_id);
CREATE INDEX watchlist_items_user_id_created_at_idx ON watchlist_items(user_id, created_at DESC);
CREATE INDEX watchlist_items_startup_idx ON watchlist_items(startup_id);
CREATE INDEX watchlist_items_campaign_idx ON watchlist_items(campaign_id);
