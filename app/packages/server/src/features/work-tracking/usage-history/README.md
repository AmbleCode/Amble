# Usage history

The Usage modal's History tab reads local coding-agent transcripts on the host and returns
token totals, API-equivalent estimated cost and cache savings by provider, model and local day
or hour.

- `index.ts` owns the per-home `UsageService`. Its scan cache and cached LiteLLM price table
  live under `$AMBLE_HOME/usage-history/`.
- `server/usage/` holds the transcript readers, pricing, dedupe, scan cache and aggregator.
  These are adapted from `matchy233/paseo-token-tally` (MIT); see
  `THIRD_PARTY_NOTICES.md` and `legal/third-party-notices.txt`.
- `package:usage.history.get.request` on the core session socket carries a bounded
  `[since, until)` window, resolution, time zone and `refresh` flag. It is gated by the
  `usageHistory` host feature and requires `daemon.read`.
- The client tab is `app/packages/app/src/usage/usage-history-panel.tsx`; its totals and
  breakdown model is `usage-history-model.ts`. The panel says costs are estimates, shows
  missing/failed/unpriced source notes, and does not leave the host.
