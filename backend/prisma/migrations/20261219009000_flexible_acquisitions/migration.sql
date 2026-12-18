BEGIN;
-- CreateEnum
CREATE TYPE "AcquisitionSellingMode" AS ENUM ('LIVE_NOW', 'SCHEDULED_AUCTION', 'OPEN_MARKETPLACE');

-- CreateEnum
CREATE TYPE "AcquisitionOfferStatus" AS ENUM ('PENDING', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AcquisitionOfferAction" AS ENUM ('SUBMITTED', 'REVISED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED');

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "accepted_offer_id" UUID,
ADD COLUMN     "auction_duration_minutes" INTEGER,
ADD COLUMN     "expected_price_paise" BIGINT,
ADD COLUMN     "expected_price_public" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "marketplace_terms" VARCHAR(3000) NOT NULL DEFAULT '',
ADD COLUMN     "minimum_offer_paise" BIGINT,
ADD COLUMN     "minimum_offer_public" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "negotiation_allowed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "offers_close_at" TIMESTAMPTZ(3),
ADD COLUMN     "selling_mode" "AcquisitionSellingMode",
ALTER COLUMN "ends_at" DROP NOT NULL;

-- AlterTable
ALTER TABLE "acquisition_campaign_details" ALTER COLUMN "starting_price_paise" DROP NOT NULL,
ALTER COLUMN "reserve_price_paise" DROP NOT NULL,
ALTER COLUMN "minimum_bid_increment_paise" DROP NOT NULL,
ALTER COLUMN "current_bid_paise" DROP NOT NULL;

-- CreateTable
CREATE TABLE "acquisition_offers" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "proposer_id" UUID NOT NULL,
    "status" "AcquisitionOfferStatus" NOT NULL DEFAULT 'PENDING',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "amount_paise" BIGINT NOT NULL,
    "terms" VARCHAR(4000) NOT NULL,
    "reason" VARCHAR(2000) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "document_key" TEXT,
    "document_size" INTEGER,
    "document_name" VARCHAR(180),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "acquisition_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acquisition_offer_revisions" (
    "offer_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "actor_id" UUID,
    "action" "AcquisitionOfferAction" NOT NULL,
    "previous_amount_paise" BIGINT,
    "previous_terms" VARCHAR(4000),
    "amount_paise" BIGINT NOT NULL,
    "terms" VARCHAR(4000) NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acquisition_offer_revisions_pkey" PRIMARY KEY ("offer_id","revision")
);

-- CreateTable
CREATE TABLE "auction_reminders" (
    "campaign_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "auction_reminders_pkey" PRIMARY KEY ("campaign_id","user_id")
);

-- CreateIndex
CREATE INDEX "acquisition_offers_campaign_id_buyer_id_idx" ON "acquisition_offers"("campaign_id", "buyer_id");

-- CreateIndex
CREATE INDEX "acquisition_offers_status_expires_at_idx" ON "acquisition_offers"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_accepted_offer_id_key" ON "campaigns"("accepted_offer_id");

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_accepted_offer_id_fkey" FOREIGN KEY ("accepted_offer_id") REFERENCES "acquisition_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_offers" ADD CONSTRAINT "acquisition_offers_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_offers" ADD CONSTRAINT "acquisition_offers_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_offer_revisions" ADD CONSTRAINT "acquisition_offer_revisions_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "acquisition_offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auction_reminders" ADD CONSTRAINT "auction_reminders_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auction_reminders" ADD CONSTRAINT "auction_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Purane acquisitions ko unki existing timing se mode milta hai.
UPDATE campaigns SET selling_mode =
  CASE WHEN status = 'SCHEDULED' OR (status = 'DRAFT' AND starts_at > CURRENT_TIMESTAMP)
    THEN 'SCHEDULED_AUCTION'::"AcquisitionSellingMode"
    ELSE 'LIVE_NOW'::"AcquisitionSellingMode" END
WHERE type = 'ACQUISITION';

-- Populated database me backfill ki deferred trigger checks ALTER TABLE se pehle flush karo.
SET CONSTRAINTS ALL IMMEDIATE;

CREATE FUNCTION default_legacy_acquisition_mode() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type = 'ACQUISITION' AND NEW.selling_mode IS NULL THEN
    NEW.selling_mode := CASE WHEN NEW.status = 'SCHEDULED' OR (NEW.status = 'DRAFT' AND NEW.starts_at > clock_timestamp())
      THEN 'SCHEDULED_AUCTION'::"AcquisitionSellingMode" ELSE 'LIVE_NOW'::"AcquisitionSellingMode" END;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'DRAFT' AND OLD.selling_mode IS DISTINCT FROM NEW.selling_mode THEN
      RAISE EXCEPTION 'selling mode is locked after publication';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER campaigns_selling_mode_default BEFORE INSERT OR UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION default_legacy_acquisition_mode();

ALTER TABLE campaigns ADD CONSTRAINT campaigns_selling_mode_type_check
  CHECK ((type = 'ACQUISITION') = (selling_mode IS NOT NULL)),
ADD CONSTRAINT campaigns_selling_mode_window_check CHECK (
  CASE WHEN selling_mode = 'OPEN_MARKETPLACE' THEN ends_at IS NULL AND auction_duration_minutes IS NULL AND status <> 'SCHEDULED'
  ELSE ends_at IS NOT NULL AND offers_close_at IS NULL AND expected_price_paise IS NULL AND minimum_offer_paise IS NULL END
),
ADD CONSTRAINT campaigns_marketplace_accepted_check CHECK (
  (accepted_offer_id IS NOT NULL) = (selling_mode IS NOT DISTINCT FROM 'OPEN_MARKETPLACE' AND status = 'SELECTED')
),
ADD CONSTRAINT campaigns_marketplace_prices_check CHECK (
  expected_price_paise > 0 AND minimum_offer_paise > 0 AND expected_price_paise >= minimum_offer_paise
),
ADD CONSTRAINT campaigns_auction_duration_check CHECK (auction_duration_minutes BETWEEN 1 AND 1100000);

ALTER TABLE acquisition_offers ADD CONSTRAINT acquisition_offers_amount_positive CHECK (amount_paise > 0),
ADD CONSTRAINT acquisition_offers_revision_positive CHECK (revision > 0),
ADD CONSTRAINT acquisition_offers_document_check CHECK (
  (document_key IS NULL AND document_name IS NULL AND document_size IS NULL)
  OR (document_key IS NOT NULL AND document_name IS NOT NULL AND document_size IS NOT NULL AND document_size > 0)
);

CREATE UNIQUE INDEX acquisition_offers_one_accepted ON acquisition_offers (campaign_id) WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX acquisition_offers_one_open_per_buyer ON acquisition_offers (campaign_id, buyer_id)
  WHERE status IN ('PENDING', 'COUNTERED');
-- Trigger records have different fields per table, so IF branches must select
-- OLD/NEW fields at runtime instead of a CASE expression referencing both shapes.
CREATE OR REPLACE FUNCTION enforce_campaign_relations() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  target_id UUID;
  target_type "CampaignType";
  target_status "CampaignStatus";
  target_mode "AcquisitionSellingMode";
  accepted_id UUID;
  selected_id UUID;
  selected_count INTEGER;
  acquisition_winner UUID;
  acquisition_highest UUID;
  acquisition_reserve_met BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'campaigns' THEN
    IF TG_OP = 'DELETE' THEN target_id := OLD.id; ELSE target_id := NEW.id; END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN target_id := OLD.campaign_id; ELSE target_id := NEW.campaign_id; END IF;
  END IF;
  SELECT "type", "status", "selected_proposal_id", selling_mode, accepted_offer_id INTO target_type, target_status, selected_id, target_mode, accepted_id FROM campaigns WHERE id = target_id;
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
  IF TG_TABLE_NAME IN ('acquisition_bids', 'proxy_bids') AND (target_type <> 'ACQUISITION' OR target_mode = 'OPEN_MARKETPLACE')
    THEN RAISE EXCEPTION 'bids require an acquisition auction'; END IF;

  IF target_mode = 'OPEN_MARKETPLACE' THEN
    IF EXISTS (
      SELECT 1 FROM acquisition_campaign_details WHERE campaign_id = target_id
        AND num_nonnulls(starting_price_paise, reserve_price_paise, minimum_bid_increment_paise, current_bid_paise) <> 0
    ) THEN RAISE EXCEPTION 'marketplace listings cannot configure auction prices'; END IF;
    IF selected_id IS NOT NULL OR (target_status = 'SELECTED' AND NOT EXISTS (
      SELECT 1 FROM acquisition_offers WHERE id = accepted_id AND campaign_id = target_id AND status = 'ACCEPTED'
    )) OR EXISTS (
      SELECT 1 FROM acquisition_offers WHERE campaign_id = target_id AND status = 'ACCEPTED' AND id IS DISTINCT FROM accepted_id
    ) THEN RAISE EXCEPTION 'selected marketplace listings require the accepted offer for this campaign'; END IF;
  ELSIF target_type = 'ACQUISITION' THEN
    IF TG_TABLE_NAME = 'acquisition_offers' THEN RAISE EXCEPTION 'offers require a marketplace listing'; END IF;
    IF EXISTS (
      SELECT 1 FROM acquisition_campaign_details WHERE campaign_id = target_id
        AND num_nonnulls(starting_price_paise, reserve_price_paise, minimum_bid_increment_paise, current_bid_paise) <> 4
    ) THEN RAISE EXCEPTION 'auctions require auction prices'; END IF;
  ELSIF TG_TABLE_NAME = 'acquisition_offers' THEN
    RAISE EXCEPTION 'offers require a marketplace listing';
  END IF;

  IF target_status = 'SELECTED' AND target_type = 'ACQUISITION' AND target_mode <> 'OPEN_MARKETPLACE' THEN
    SELECT winner_id, highest_bidder_id, reserve_met INTO acquisition_winner, acquisition_highest, acquisition_reserve_met
      FROM acquisition_campaign_details WHERE campaign_id = target_id;
    IF selected_id IS NOT NULL OR acquisition_winner IS NULL OR acquisition_winner <> acquisition_highest OR acquisition_reserve_met IS NOT TRUE
      THEN RAISE EXCEPTION 'selected acquisition campaigns require a reserve-qualified winner and no proposal id'; END IF;
    IF EXISTS (SELECT 1 FROM funding_proposals WHERE campaign_id = target_id AND status = 'SELECTED')
      OR EXISTS (SELECT 1 FROM partnership_proposals WHERE campaign_id = target_id AND status = 'SELECTED')
      THEN RAISE EXCEPTION 'acquisition campaigns cannot select funding or partnership proposals'; END IF;
  ELSIF target_status = 'SELECTED' AND target_type <> 'ACQUISITION' THEN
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

CREATE CONSTRAINT TRIGGER acquisition_offers_relations
  AFTER INSERT OR UPDATE OR DELETE ON acquisition_offers
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();

CREATE FUNCTION prevent_offer_history_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'offer revision history is append-only';
END $$;

CREATE TRIGGER acquisition_offer_revisions_append_only
  BEFORE UPDATE ON acquisition_offer_revisions FOR EACH ROW EXECUTE FUNCTION prevent_offer_history_update();

COMMIT;
