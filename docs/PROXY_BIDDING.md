# Automatic bidding

Buyers enter a private maximum and an increment at least equal to the auction minimum. They confirm enabling or increasing their limit. Updating or disabling automation does not retract committed bids, and a manual bid does not change the private commitment.

The engine orders contenders by maximum, registration order and bidder ID. It calculates the competitive price using the winning contender's increment and caps the amount at that bidder's maximum. A new leader has to meet the public minimum. Legacy settings use the auction's increment. Existing seller reserve and anti-sniping rules still apply.

Campaign row lock ke andar calculation hoti hai. Request retry same idempotency key se original response leta hai. Public events me private cap, increment aur tie priority nahi aati.
