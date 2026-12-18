# VentureBid architecture

The React app calls Express for sessions, discovery, campaigns and data rooms. PostgreSQL and Prisma store application state. Redis supports request limits, password recovery, BullMQ and Socket.IO pub/sub. Cloudinary stores media and authenticated PDFs. The document worker uses Gemini and pgvector for authorized retrieval.

Funding, partnership and acquisition share the Campaign lifecycle. Both acquisition auction modes reuse the auction engine. Open Marketplace uses private offers with append-only revisions. Mutations use campaign-first row locking to serialize mode changes, auction activation, negotiation and listing closure.

The database outbox schedules delayed jobs and delivers committed events. Public lifecycle and bidding metadata use campaign rooms. Negotiation events carry identifiers and revision metadata in authenticated user rooms. PostgreSQL stores notifications for offline users. Full terms come from authorized API reads.

Cloudinary aur Gemini calls DB transactions ke bahar rehte hain. Worker retries aur reconciliation scheduled kaam recover karte hain. Private read se pehle service permission check karti hai.

- [Database architecture](database-architecture.md)
- [API reference](API.md)
- [Acquisition engine](ACQUISITION_ENGINE.md)
- [Flexible selling modes](FLEXIBLE_SELLING_MODES.md)
- [Data-room security](DATA_ROOM_SECURITY.md)
- [Live Auctions](LIVE_AUCTION_PLATFORM.md)
- [Marketplace integration](INTEGRATION.md)
