# Live Auctions

The navigation opens a marketplace with Live Now, Upcoming Auctions and Recently Closed sections. PostgreSQL applies the search, industry, stage, status, amount and time filters before pagination. A scheduled auction moves into Live Now after activation.

The dedicated room shows startup details, private documents for authorized users, public bid aliases, manual bidding and private automatic settings. Upcoming rooms show local start time and reminders. Closed rooms show a simulated prospective buyer selection, no bids, an unmet reserve, or cancellation.

The room refreshes committed state on reconnect. Participant counts are informational and deduplicate authenticated tabs on the API instance. Countdown browser me dikhta hai, lekin bid acceptance aur closure PostgreSQL ke clock se decide hote hain.
