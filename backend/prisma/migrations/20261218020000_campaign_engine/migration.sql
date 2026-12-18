CREATE TYPE "CampaignType" AS ENUM ('FUNDING', 'PARTNERSHIP', 'ACQUISITION');
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'CLOSED', 'SELECTED', 'CANCELLED', 'NO_DEAL');
CREATE TYPE "CampaignVisibility" AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE "ProposalStatus" AS ENUM ('ACTIVE', 'SELECTED', 'WITHDRAWN');

CREATE TABLE "campaigns" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "startup_id" UUID NOT NULL,
  "founder_id" UUID NOT NULL,
  "type" "CampaignType" NOT NULL,
  "title" VARCHAR(140) NOT NULL,
  "description" VARCHAR(5000) NOT NULL,
  "starts_at" TIMESTAMPTZ(3) NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
  "visibility" "CampaignVisibility" NOT NULL DEFAULT 'PRIVATE',
  "offer_visibility" VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
  "version" INTEGER NOT NULL DEFAULT 1,
  "selected_proposal_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaigns_window_check" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "campaigns_version_check" CHECK ("version" > 0),
  CONSTRAINT "campaigns_offer_visibility_check" CHECK ("offer_visibility" IN ('PRIVATE', 'COUNT_ONLY', 'PUBLIC_TERMS')),
  CONSTRAINT "campaigns_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE,
  CONSTRAINT "campaigns_founder_id_fkey" FOREIGN KEY ("founder_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "campaigns_id_type_key" UNIQUE ("id", "type")
);
CREATE INDEX "campaigns_startup_id_status_idx" ON "campaigns"("startup_id", "status");
CREATE INDEX "campaigns_status_starts_at_ends_at_idx" ON "campaigns"("status", "starts_at", "ends_at");
CREATE UNIQUE INDEX "campaigns_one_active_per_startup_idx" ON "campaigns"("startup_id") WHERE "status" IN ('SCHEDULED', 'ACTIVE');

CREATE TABLE "funding_campaign_details" (
  "campaign_id" UUID NOT NULL PRIMARY KEY REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "target_paise" BIGINT NOT NULL CHECK ("target_paise" > 0),
  "minimum_paise" BIGINT NOT NULL CHECK ("minimum_paise" > 0),
  "max_equity_bps" INTEGER NOT NULL CHECK ("max_equity_bps" BETWEEN 1 AND 10000),
  "purpose" VARCHAR(2000) NOT NULL,
  "investor_requirements" VARCHAR(2000) NOT NULL DEFAULT '',
  CHECK ("minimum_paise" <= "target_paise")
);
CREATE TABLE "partnership_campaign_details" (
  "campaign_id" UUID NOT NULL PRIMARY KEY REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "required_skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "desired_experience" VARCHAR(2000) NOT NULL DEFAULT '',
  "responsibilities" VARCHAR(3000) NOT NULL,
  "weekly_hours" INTEGER CHECK ("weekly_hours" BETWEEN 1 AND 168),
  "capital_contribution_paise" BIGINT CHECK ("capital_contribution_paise" >= 0),
  "min_ownership_bps" INTEGER CHECK ("min_ownership_bps" BETWEEN 0 AND 10000),
  "max_ownership_bps" INTEGER CHECK ("max_ownership_bps" BETWEEN 0 AND 10000),
  "location_preference" VARCHAR(160) NOT NULL DEFAULT 'REMOTE',
  CHECK ("min_ownership_bps" IS NULL OR "max_ownership_bps" IS NULL OR "min_ownership_bps" <= "max_ownership_bps")
);

CREATE TABLE "funding_proposals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "campaign_id" UUID NOT NULL REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "investor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "investment_paise" BIGINT NOT NULL CHECK ("investment_paise" > 0),
  "equity_bps" INTEGER NOT NULL CHECK ("equity_bps" BETWEEN 1 AND 10000),
  "mentorship" VARCHAR(2000) NOT NULL DEFAULT '',
  "industry_connections" VARCHAR(2000) NOT NULL DEFAULT '',
  "marketing_support" VARCHAR(2000) NOT NULL DEFAULT '',
  "operational_support" VARCHAR(2000) NOT NULL DEFAULT '',
  "conditions" VARCHAR(3000) NOT NULL DEFAULT '',
  "term_sheet_key" VARCHAR(500),
  "status" "ProposalStatus" NOT NULL DEFAULT 'ACTIVE',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("campaign_id", "investor_id")
);
CREATE INDEX "funding_proposals_campaign_id_status_idx" ON "funding_proposals"("campaign_id", "status");

CREATE TABLE "partnership_proposals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "campaign_id" UUID NOT NULL REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "candidate_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "experience" VARCHAR(2000) NOT NULL DEFAULT '',
  "responsibilities" VARCHAR(3000) NOT NULL,
  "weekly_hours" INTEGER NOT NULL CHECK ("weekly_hours" BETWEEN 1 AND 168),
  "capital_contribution_paise" BIGINT CHECK ("capital_contribution_paise" >= 0),
  "requested_ownership_bps" INTEGER NOT NULL CHECK ("requested_ownership_bps" BETWEEN 0 AND 10000),
  "motivation" VARCHAR(2000) NOT NULL,
  "portfolio_links" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "supporting_document_key" VARCHAR(500),
  "status" "ProposalStatus" NOT NULL DEFAULT 'ACTIVE',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("campaign_id", "candidate_id")
);
CREATE INDEX "partnership_proposals_campaign_id_status_idx" ON "partnership_proposals"("campaign_id", "status");

CREATE TABLE "proposal_revisions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "funding_proposal_id" UUID REFERENCES "funding_proposals"("id") ON DELETE CASCADE,
  "partnership_proposal_id" UUID REFERENCES "partnership_proposals"("id") ON DELETE CASCADE,
  "revision" INTEGER NOT NULL,
  "previous_terms" JSONB,
  "updated_terms" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("funding_proposal_id", "partnership_proposal_id") = 1),
  UNIQUE ("funding_proposal_id", "revision"),
  UNIQUE ("partnership_proposal_id", "revision")
);

CREATE TABLE "idempotency_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "scope" VARCHAR(100) NOT NULL,
  "campaign_id" UUID NOT NULL REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "key" VARCHAR(128) NOT NULL,
  "fingerprint" CHAR(64) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PROCESSING' CHECK ("status" IN ('PROCESSING', 'COMPLETED')),
  "response_status" INTEGER,
  "response_body" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  UNIQUE ("user_id", "scope", "key")
);
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

CREATE TABLE "notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "campaign_id" UUID,
  "type" VARCHAR(60) NOT NULL,
  "dedupe_key" VARCHAR(200) UNIQUE,
  "payload" JSONB NOT NULL,
  "read_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);

CREATE TABLE "outbox_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "type" VARCHAR(100) NOT NULL,
  "dedupe_key" VARCHAR(200) UNIQUE,
  "aggregate_id" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "outbox_events_processed_at_available_at_idx" ON "outbox_events"("processed_at", "available_at");

-- Ek campaign par sirf ek chosen proposal allow hai, chahe proposal type kuch bhi ho.
CREATE UNIQUE INDEX "funding_one_selected_per_campaign_idx" ON "funding_proposals"("campaign_id") WHERE "status" = 'SELECTED';
CREATE UNIQUE INDEX "partnership_one_selected_per_campaign_idx" ON "partnership_proposals"("campaign_id") WHERE "status" = 'SELECTED';

-- PostgreSQL guard karta hai ki typed details aur proposal rows sahi campaign type ke saath hon.
CREATE FUNCTION enforce_campaign_relations() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  target_id UUID;
  target_type "CampaignType";
  target_status "CampaignStatus";
  selected_id UUID;
  selected_count INTEGER;
BEGIN
  target_id := CASE WHEN TG_TABLE_NAME = 'campaigns' THEN COALESCE(NEW.id, OLD.id) ELSE COALESCE(NEW.campaign_id, OLD.campaign_id) END;
  SELECT "type", "status", "selected_proposal_id" INTO target_type, target_status, selected_id FROM campaigns WHERE id = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF EXISTS (SELECT 1 FROM funding_campaign_details WHERE campaign_id = target_id)
      AND target_type <> 'FUNDING' THEN RAISE EXCEPTION 'funding details require a funding campaign'; END IF;
  IF EXISTS (SELECT 1 FROM partnership_campaign_details WHERE campaign_id = target_id)
      AND target_type <> 'PARTNERSHIP' THEN RAISE EXCEPTION 'partnership details require a partnership campaign'; END IF;
  IF TG_TABLE_NAME = 'campaigns' THEN
    IF target_type = 'FUNDING' AND NOT EXISTS (SELECT 1 FROM funding_campaign_details WHERE campaign_id = target_id)
      THEN RAISE EXCEPTION 'funding campaign details are required'; END IF;
    IF target_type = 'PARTNERSHIP' AND NOT EXISTS (SELECT 1 FROM partnership_campaign_details WHERE campaign_id = target_id)
      THEN RAISE EXCEPTION 'partnership campaign details are required'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'funding_proposals' AND target_type <> 'FUNDING'
      THEN RAISE EXCEPTION 'funding proposals require a funding campaign'; END IF;
  IF TG_TABLE_NAME = 'partnership_proposals' AND target_type <> 'PARTNERSHIP'
      THEN RAISE EXCEPTION 'partnership proposals require a partnership campaign'; END IF;

  IF target_status = 'SELECTED' THEN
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

CREATE CONSTRAINT TRIGGER campaigns_relations_check AFTER INSERT OR UPDATE ON campaigns
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER funding_details_relations_check AFTER INSERT OR UPDATE OR DELETE ON funding_campaign_details
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER partnership_details_relations_check AFTER INSERT OR UPDATE OR DELETE ON partnership_campaign_details
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER funding_proposal_relations_check AFTER INSERT OR UPDATE OR DELETE ON funding_proposals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();
CREATE CONSTRAINT TRIGGER partnership_proposal_relations_check AFTER INSERT OR UPDATE OR DELETE ON partnership_proposals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_campaign_relations();

-- Allowed state transitions database layer par bhi guarded hain, sirf UI par nahi.
CREATE FUNCTION enforce_campaign_transition() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status = 'DRAFT' AND NEW.status IN ('SCHEDULED','ACTIVE','CANCELLED')) OR
          (OLD.status = 'SCHEDULED' AND NEW.status IN ('ACTIVE','CLOSED','CANCELLED')) OR
          (OLD.status = 'ACTIVE' AND NEW.status IN ('CLOSED','CANCELLED')) OR
          (OLD.status = 'CLOSED' AND NEW.status IN ('SELECTED','NO_DEAL'))) THEN
    RAISE EXCEPTION 'invalid campaign state transition: % to %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaigns_state_transition BEFORE UPDATE OF status ON campaigns
  FOR EACH ROW EXECUTE FUNCTION enforce_campaign_transition();

-- Revision audit records append-only hain; revisions ko overwrite karna history ko mita dega.
CREATE FUNCTION prevent_revision_edit() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'proposal revisions are immutable';
END $$;
CREATE TRIGGER proposal_revisions_immutable BEFORE UPDATE ON proposal_revisions
  FOR EACH ROW EXECUTE FUNCTION prevent_revision_edit();
