ALTER TABLE "acquisition_bids" DROP CONSTRAINT "acquisition_bids_bidder_id_fkey";
ALTER TABLE "acquisition_bids"
  ADD CONSTRAINT "acquisition_bids_bidder_id_fkey"
  FOREIGN KEY ("bidder_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
