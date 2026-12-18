// Adapter rooms se count nikalta hai, isliye disconnect aur multiple tabs ka alag stale counter nahi rehta.
export function createAuctionPresence() {
  let io;
  return {
    bind(server) {
      io = server;
    },
    count(campaignId) {
      const sockets = io?.sockets.adapter.rooms.get(`auction-presence:${campaignId}`) ?? [];
      return new Set(
        [...sockets].map((id) => io.sockets.sockets.get(id)?.data.userId).filter(Boolean),
      ).size;
    },
  };
}
