# VentureBid demonstrations

Sixteen fictional startups cover industries including healthcare, retail, climate, agriculture, and software. The four photo listings use original, AI-generated editorial cover photos. The other twelve use illustrated covers and product views.

Run `npm run seed:demos -w backend` against a development or test database. The script checks the known synthetic owner and uses stable identifiers for each startup and campaign. It removes the three specifically identified legacy demo listings only when they belong to that owner, are flagged as demo records and have no images or campaigns. It never removes their owner or authentication records. Eight historical examples are closed. ParcelNest and StudioRelay accept practice proposals, and TrailLedger and ShelfSignal accept simulated auction bids. Their initial windows run for 30 days from seeding. Rerunning the seed preserves the deadlines and participation. Production discovery excludes these listings.

The Cloudinary asset ID includes an artwork content digest. On repeat runs the uploader checks for that exact authenticated asset before creating it. With no Cloudinary credentials, the development API can serve the original generated SVGs and the seed reports local delivery. A configured Cloudinary failure stops the seed so it cannot claim hosted artwork.

Run `npm run seed:demos -w backend -- --photos-only` to add or refresh the four photo listings. DockTrace and VoltCrew start as live practice auctions with two-year windows. QuietDesk and FieldKind accept private practice offers without a closing deadline. The development API serves the WebP covers from the repository. Reruns preserve campaign state, deadlines and participation.

Run `npm run seed:demo-documents -w backend` after the startup seed and start the worker. It uploads synthetic due diligence briefs to private Cloudinary storage, verifies the private read, deduplicates by content hash and queues indexing with explicit consent for these generated documents. The public-approved visibility applies to authenticated users through the API. The files state that their financial figures are illustrative.
