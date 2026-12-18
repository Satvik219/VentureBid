ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_campaign_id_fkey"
  FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE;
ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_aggregate_id_fkey"
  FOREIGN KEY ("aggregate_id") REFERENCES "campaigns"("id") ON DELETE CASCADE;
CREATE INDEX "notifications_campaign_id_idx" ON "notifications"("campaign_id");
