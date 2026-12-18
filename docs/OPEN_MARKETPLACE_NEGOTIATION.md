# Open Marketplace negotiation

Buyers submit an amount, terms and a reason for their interest. They can add an expiration date and a proposal PDF. A buyer can have one open negotiation per listing. Founders can compare buyer profiles, conditions and history on the listing. Both parties can return through **Dashboard → Acquisition Offers**.

The buyer can withdraw an open offer or revise their own current terms. The recipient of the latest terms can accept, reject or counter. The founder's negotiation preference controls counteroffers. Buyers and founders can pass counteroffers back and forth.

| Status    | How the offer gets there                                        |
| --------- | --------------------------------------------------------------- |
| Pending   | Buyer submits or revises the first proposal                     |
| Countered | Recipient sends a counteroffer                                  |
| Accepted  | Recipient accepts the current revision and the listing closes   |
| Rejected  | Recipient rejects or the listing closes with a different result |
| Withdrawn | Buyer withdraws an open negotiation                             |
| Expired   | The current proposal passes its expiration time                 |

Every change appends a revision with actor, action, timestamp, previous amount and terms, and resulting amount and terms. Acceptance locks the campaign and offer, sets the accepted offer ID and closes remaining negotiations in one transaction. A partial unique index enforces a single accepted offer. Accepted terms are non-binding and subject to due diligence and a separate transfer agreement.

Buyer A ke private terms Buyer B ko nahi milte. Har change ka purana version history mein rehta hai. Do accept requests ek saath aayein to campaign lock se ek hi result commit hota hai. Private alerts use authenticated user rooms and remain available in the dashboard when the recipient reconnects.
