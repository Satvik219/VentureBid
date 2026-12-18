CREATE SEQUENCE "acquisition_bid_priority_seq" AS BIGINT;
ALTER TABLE "acquisition_bids"
  ADD COLUMN "registration_order" BIGINT NOT NULL DEFAULT nextval('acquisition_bid_priority_seq');
ALTER TABLE "proxy_bids"
  ADD COLUMN "registration_order" BIGINT NOT NULL DEFAULT nextval('acquisition_bid_priority_seq');
