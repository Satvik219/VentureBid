-- Expired acquisition auctions finalize directly as SELECTED or NO_DEAL;
-- other campaign types keep their existing CLOSED-before-selection path.
CREATE OR REPLACE FUNCTION enforce_campaign_transition() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = NEW.status THEN RETURN NEW; END IF;
  IF NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('SCHEDULED','ACTIVE','CANCELLED')) OR
    (OLD.status = 'SCHEDULED' AND NEW.status IN ('ACTIVE','CLOSED','CANCELLED')) OR
    (OLD.status = 'ACTIVE' AND NEW.status IN ('CLOSED','CANCELLED')) OR
    (OLD.status = 'CLOSED' AND NEW.status IN ('SELECTED','NO_DEAL')) OR
    (NEW.type = 'ACQUISITION' AND OLD.status IN ('SCHEDULED','ACTIVE') AND NEW.status IN ('SELECTED','NO_DEAL'))
  ) THEN
    RAISE EXCEPTION 'invalid campaign state transition: % to %', OLD.status, NEW.status;
  END IF;
  RETURN NEW;
END $$;
