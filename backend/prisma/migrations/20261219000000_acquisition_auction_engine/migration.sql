CREATE TYPE "AcquisitionBidSource" AS ENUM ('MANUAL', 'PROXY');

CREATE TABLE "acquisition_campaign_details" (
  "campaign_id" UUID NOT NULL PRIMARY KEY REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "assets_included" TEXT[] NOT NULL,
  "assets_excluded" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "seller_ownership_rights" VARCHAR(3000) NOT NULL,
  "license_information" VARCHAR(3000) NOT NULL,
  "source_code_availability" VARCHAR(30) NOT NULL CHECK ("source_code_availability" IN ('AVAILABLE', 'PARTIAL', 'NOT_INCLUDED', 'NOT_APPLICABLE')),
  "demo_url" VARCHAR(500),
  "technical_documentation_url" VARCHAR(500),
  "business_model" VARCHAR(2000) NOT NULL,
  "market_research" VARCHAR(3000) NOT NULL,
  "transfer_conditions" VARCHAR(3000) NOT NULL,
  "seller_declaration_accepted_at" TIMESTAMPTZ(3) NOT NULL,
  "starting_price_paise" BIGINT NOT NULL CHECK ("starting_price_paise" > 0),
  "reserve_price_paise" BIGINT NOT NULL CHECK ("reserve_price_paise" >= "starting_price_paise"),
  "reserve_price_public" BOOLEAN NOT NULL DEFAULT FALSE,
  "minimum_bid_increment_paise" BIGINT NOT NULL CHECK ("minimum_bid_increment_paise" > 0),
  "current_bid_paise" BIGINT NOT NULL CHECK ("current_bid_paise" >= "starting_price_paise"),
  "highest_bidder_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "winner_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "reserve_met" BOOLEAN NOT NULL DEFAULT FALSE,
  "bid_sequence" BIGINT NOT NULL DEFAULT 0 CHECK ("bid_sequence" >= 0),
  "extension_count" INTEGER NOT NULL DEFAULT 0 CHECK ("extension_count" BETWEEN 0 AND 10),
  "max_extensions" INTEGER NOT NULL DEFAULT 10 CHECK ("max_extensions" BETWEEN 0 AND 10),
  CHECK (cardinality("assets_included") > 0),
  CHECK ("winner_id" IS NULL OR "reserve_met" = TRUE)
);

CREATE TABLE "acquisition_bids" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "campaign_id" UUID NOT NULL REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "bidder_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "sequence" BIGINT NOT NULL CHECK ("sequence" > 0),
  "amount_paise" BIGINT NOT NULL CHECK ("amount_paise" > 0),
  "source" "AcquisitionBidSource" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("campaign_id", "sequence")
);
CREATE INDEX "acquisition_bids_campaign_created_sequence_idx" ON "acquisition_bids"("campaign_id", "created_at" DESC, "sequence" DESC);

CREATE TABLE "proxy_bids" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "campaign_id" UUID NOT NULL REFERENCES "acquisition_campaign_details"("campaign_id") ON DELETE CASCADE,
  "bidder_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "maximum_paise" BIGINT NOT NULL CHECK ("maximum_paise" > 0),
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "priority_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("campaign_id", "bidder_id")
);
CREATE INDEX "proxy_bids_campaign_active_maximum_priority_idx" ON "proxy_bids"("campaign_id", "active", "maximum_paise" DESC, "priority_at");

-- Existing SELECTED campaigns point at funding/partnership proposals. Acquisition
-- auctions instead require exactly one seller-declared reserve-qualified winner.
CREATE OR REPLACE FUNCTION enforce_campaign_relations() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  target_id UUID;
  target_type "CampaignType";
  target_status "CampaignStatus";
  selected_id UUID;
  selected_count INTEGER;
  acquisition_winner UUID;
  acquisition_highest UUID;
  acquisition_reserve_met BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_id := CASE WHEN TG_TABLE_NAME = 'campaigns' THEN OLD.id ELSE OLD.campaign_id END;
  ELSE
    target_id := CASE WHEN TG_TABLE_NAME = 'campaigns' THEN NEW.id ELSE NEW.campaign_id END;
  END IF;
  SELECT "type", "status", "selected_proposal_id" INTO target_type, target_status, selected_id FROM campaigns WHERE id = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF EXISTS (SELECT 1 FROM funding_campaign_details WHERE campaign_id = target_id) AND target_type <> 'FUNDING'
    THEN RAISE EXCEPTION 'funding details require a funding campaign'; END IF;
  IF EXISTS (SELECT 1 FROM partnership_campaign_details WHERE campaign_id = target_id) AND target_type <> 'PARTNERSHIP'
    THEN RAISE EXCEPTION 'partnership details require a partnership campaign'; END IF;
  IF EXISTS (SELECT 1 FROM acquisition_campaign_details WHERE campaign_id = target_id) AND target_type <> 'ACQUISITION'
    THEN RAISE EXCEPTION 'acquisition details require an acquisition campaign'; END IF;

  IF TG_TABLE_NAME = 'campaigns' THEN
    IF target_type = 'FUNDING' AND NOT EXISTS (SELECT 1 FROM funding_campaign_details WHERE campaign_id = target_id)
      THEN RAISE EXCEPTION 'funding campaign details are required'; END IF;
    IF target_type = 'PARTNERSHIP' AND NOT EXISTS (SELECT 1 FROM partnership_campaign_details WHERE campaign_id = target_id)
      THEN RAISE EXCEPTION 'partnership campaign details are required'; END IF;
    IF target_type = 'ACQUISITION' AND NOT EXISTS (SELECT 1 FROM acquisition_campaign_details WHERE campaign_id = target_id)
      THEN RAISE EXCEPTION 'acquisition campaign details are required'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'funding_proposals' AND target_type <> 'FUNDING'
    THEN RAISE EXCEPTION 'funding proposals require a funding campaign'; END IF;
  IF TG_TABLE_NAME = 'partnership_proposals' AND target_type <> 'PARTNERSHIP'
    THEN RAISE EXCEPTION 'partnership proposals require a partnership campaign'; END IF;
  IF TG_TABLE_NAME IN ('acquisition_bids', 'proxy_bids') AND target_type <> 'ACQUISITION'
    THEN RAISE EXCEPTION 'bids require an acquisition campaign'; END IF;

  IF target_status = 'SELECTED' AND target_type = 'ACQUISITION' THEN
    SELECT winner_id, highest_bidder_id, reserve_met INTO acquisition_winner, acquisition_highest, acquisition_reserve_met
      FROM acquisition_campaign_details WHERE campaign_id = target_id;
    IF selected_id IS NOT NULL OR acquisition_winner IS NULL OR acquisition_winner <> acquisition_highest OR acquisition_reserve_met IS NOT TRUE
      THEN RAISE EXCEPTION 'selected acquisition campaigns require a reserve-qualified winner and no proposal id'; END IF;
    IF EXISTS (SELECT 1 FROM funding_proposals WHERE campaign_id = target_id AND status = 'SELECTED')
      OR EXISTS (SELECT 1 FROM partnership_proposals WHERE campaign_id = target_id AND status = 'SELECTED')
      THEN RAISE EXCEPTION 'acquisition campaigns cannot select funding or partnership proposals'; END IF;
  ELSIF target_status = 'SELECTED' THEN
    SELECT (SELECT count(*) FROM funding_proposals WHERE campaign_id = target_id AND status = 'SELECTED') +
           (SELECT count(*) FROM partnership_proposals WHERE campaign_id = target_id AND status = 'SELECTED')
      INTO selected_count;
    IF selected_count <> 1 OR selected_id IS NULL
      THEN RAISE EXCEPTION 'selected campaigns must reference exactly one selected proposal'; END IF;
    IF target_type = 'FUNDING' AND NOT EXISTS (SELECT 1 FROM funding_proposals WHERE id = selected_id AND campaign_id = target_id AND status = 'SELECTED')
      THEN RAISE EXCEPTION 'selected proposal must belong to the funding campaign'; END IF;
    IF target_type = 'PARTNERSHIP' AND NOT EXISTS (SELECT 1 FROM partnership_proposals WHERE id = selected_id AND campaign_id = target_id AND status = 'SELECTED')
      THEN RAISE EXCEPTION 'selected proposal must belong to the partnership campaign'; END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER acquisition_details_relations_check AFTER INSERT OR UPDATE OR DELETE ON acquisition_campaign_details
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER acquisition_bids_relations_check AFTER INSERT OR UPDATE OR DELETE ON acquisition_bids
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER proxy_bids_relations_check AFTER INSERT OR UPDATE OR DELETE ON proxy_bids
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
