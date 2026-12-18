# Reply costs and monthly API limit

The per-reply ledger is adapted from stv1024/token-ledger (MIT; see `THIRD_PARTY_NOTICES.md`).
The monthly spending cap idea is adapted from [n8n-io/nod](https://github.com/n8n-io/nod)
(Apache-2.0; see `legal/licenses/n8n-io-nod-Apache-2.0.txt`).

## Monthly cap

- `daemon.monthlyApiLimitUsd` in `config.json` (`null`/absent means no cap; 0–1,000,000 USD) is
  editable in Settings > This computer > Monthly API spending limit and shown in the sidebar's
  reply-cost details alongside this month's total. Setting it is owner-only like other host
  settings.
- New turns (`send_agent_message_request`) are refused with a plain explanation when the local
  calendar month's provider-reported cost reaches the cap. The window rolls over at local
  midnight on the first of the month, matching the sidebar's local-day totals.
- Only provider-reported prices count. Calls with no reported price are visible in the summary's
  `unpriced` count but never consume or block the cap. A damaged ledger fails open (the person is
  not locked out of every chat) and logs a warning.
- The guard runs before a message is queued or resolves attachments, so no provider call is made
  for a refused message. Raising or clearing the limit takes effect on the next message; there is
  no restart. The limit does not stop work already running.
