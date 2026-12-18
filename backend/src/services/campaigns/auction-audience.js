// Sirf private notification recipients nikalte hain. Public response me user IDs nahi jaate.
export async function auctionAudience(client, campaignId) {
  const rows = await client.$queryRaw`
    SELECT bidder_id AS user_id FROM acquisition_bids WHERE campaign_id = ${campaignId}::uuid
    UNION SELECT bidder_id FROM proxy_bids WHERE campaign_id = ${campaignId}::uuid AND active
    UNION SELECT user_id FROM watchlist_items WHERE campaign_id = ${campaignId}::uuid
  `;
  return rows.map(({ user_id }) => user_id);
}
