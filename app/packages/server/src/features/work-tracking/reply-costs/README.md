# Reply costs and monthly API limit

The per-reply ledger is adapted from stv1024/token-ledger (MIT; see `THIRD_PARTY_NOTICES.md`).
The monthly spending cap idea is adapted from [n8n-io/nod](https://github.com/n8n-io/nod)
(Apache-2.0; see `legal/licenses/n8n-io-nod-Apache-2.0.txt`).

## Monthly cap

- `daemon.monthlyApiLimitUsd` in `config.json` (`null`/absent means no cap; 0–1,000,000 USD) is
  editable in Settings > This computer > Monthly API spending limit and shown in the sidebar's
  reply-cost details alongside this month's total. Setting it is owner-only like other host
  settings.
- Every new foreground turn is refused with a plain explanation when the local calendar month's
  provider-reported cost reaches the cap: typed messages, new chats, schedules and heartbeats, Bots,
  channel messages, agent-to-agent messages and queued messages. The window rolls over at local
  midnight on the first of the month, matching the sidebar's local-day totals.
- Not covered: steering an already running turn (other than a typed message), turns a provider starts
  on its own, and side questions sent between agents.
- Only provider-reported prices count. Calls with no reported price are visible in the summary's
  `unpriced` count but never consume or block the cap. A damaged ledger fails open (the person is
  not locked out of every chat) and logs a warning.
- The agent manager checks the cap before asking the provider to start a turn. A typed message is
  also refused before it is queued, so the composer keeps it; other refused prompts are recorded in
  the chat as rejected. A queued or agent message refused this way is not retried. Account switching
  ignores the refusal. Raising or clearing the limit takes effect on the next turn; there is no
  restart. The limit does not stop work already running.
