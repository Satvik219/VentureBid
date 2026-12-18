# Notifications

The dashboard provides a persistent feed, unread count, individual read control, and mark all as read. Links open the applicable campaign, auction, marketplace negotiation, or startup.

Campaign changes and their outbox events commit together. A worker sends a refresh signal through private user rooms and persists alerts using unique deduplication keys. Data-room notifications persist with the access or document change and signal recipients after commit.

Offline user PostgreSQL se feed dobara padhta hai. Same event retry se duplicate notification nahi banti.
