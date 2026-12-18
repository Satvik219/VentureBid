# Scheduled auctions

The founder selects **Schedule Live Auction**, sets a local start date and time, and chooses the auction duration. Buyers see the upcoming time in their local timezone, the duration and the starting price. They can request startup Data Room access and set an auction reminder.

Publication saves the scheduled campaign and its outbox record in one transaction. The worker enqueues deterministic BullMQ activation, reminder and close jobs. The reminder window opens 15 minutes before the start. Reconciliation catches due work and late subscribers. Persistent notifications use unique deduplication keys.

Activation rechecks PostgreSQL time and campaign state after acquiring the row lock. It activates only a scheduled campaign within its valid window. An auction that misses its entire window is finalized under the shared auction engine. Both auction modes use the same bid, proxy, reserve and anti-sniping mechanics.

Run `npm run worker -w backend` alongside the web app and API. BullMQ timing trigger deta hai. Campaign status DB clock aur committed state se decide hota hai. Browser reconnect par API se latest status aur version milte hain.
