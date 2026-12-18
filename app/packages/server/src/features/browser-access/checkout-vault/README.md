# Checkout vault: saved cards and delivery addresses

Checkout details the agent never sees, extending the Vault ideas from
[n8n-io/nod](https://github.com/n8n-io/nod) (Apache-2.0; see
`legal/licenses/n8n-io-nod-Apache-2.0.txt`) to Amble's browser tools.

## What is stored

- **Cards:** label, cardholder, full number, expiry month/year. A CVV is accepted only for one
  fill and is never stored (the card schema has no CVV field). Card numbers are Luhn-checked and
  expired cards are refused. Files are AES-256-GCM encrypted one per record under
  `<paseoHome>/checkout-vault/`, with an owner-only separate key file and the record id as AAD.
- **Addresses:** recipient, lines, city, region, postal code, country and optional phone, in the
  same encrypted store. `listCards()`/`listAddresses()` return safe summaries only (last 4,
  brand, holder and expiry for cards).
- **Claims:** `<paseoHome>/checkout-vault/claims.json` is a one-use ledger. A claim is written
  (`claimed`) when the prompt opens, moved to `entered` and persisted **before** private values
  reach the page, then `submitted`, `failed` or `uncertain`. A partial fill is marked `uncertain`;
  the service never replays it and tells the agent to inspect the page instead. Cancelling or
  timing out marks the claim `cancelled`.

## Flow

1. The agent calls `request_payment_card` or `request_delivery_address` with the tab's browser id.
   It must first confirm the checkout page (and for cards, the merchant and amount).
2. The host publishes a private card on the shared prompt stream (`ambleCheckoutVault` metadata)
   listing saved summaries. The card comes from the owner's form:
   - saved card + a one-fill security code, or a new card with an optional "save" switch;
   - saved address, or a new address with an optional "save" switch.
3. The host fills the page's own fields (`fillCard` / `fillAddress`), re-reading the origin before
   every write. It **never presses Pay or Place order**; the person still approves that press
   through the browser press guard.
4. Saved details are listed and removed in Settings > Connections (and a Bot's settings), through
   `checkout_vault.list.request` / `checkout_vault.forget.request` (owner authority only). Responses
   never contain a full card number or CVV.

## Boundaries

- Card values exist only in the permission response and the fill call; they are not logged,
  echoed (responses are reconstructed from constants) or included in tool results.
- The agent tool never receives the card/address, only a status and the number of fields filled.
- A changed tab origin fails the fill before any write; a moved page after partial entry becomes
  `uncertain`.
- Not covered: 3-D Secure challenges, saved bank accounts, and sites whose checkout is not a
  readable form (such as canvas-only checkouts).
