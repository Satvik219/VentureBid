-- Trigger records have different fields per table, so IF branches must select
-- OLD/NEW fields at runtime instead of a CASE expression referencing both shapes.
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
  IF TG_TABLE_NAME = 'campaigns' THEN
    IF TG_OP = 'DELETE' THEN target_id := OLD.id; ELSE target_id := NEW.id; END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN target_id := OLD.campaign_id; ELSE target_id := NEW.campaign_id; END IF;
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
