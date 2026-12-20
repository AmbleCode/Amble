# Handoff recovery

Owner-only view and recovery for Bot-to-Bot handoffs on this computer.

- `store.ts`: durable ledger at `<paseoHome>/bot/handoff-recovery/ledger.json`. It records who
  handed what to which Bot, the outcome, and each attempt. One serial writer; a damaged file is
  reported as unavailable, never treated as empty.
- `service.ts`: `list` shows who is waiting on whom and why (working, waiting for you, no reply,
  failed, paused). `retry`, `pause`, `resume` and `reassign` are Owner actions. Pause stops the
  target's exact observed run (`cancelBotRunIfCurrent`) with the run token captured at delivery,
  so it cannot interrupt a later or unrelated run; a refused stop leaves the handoff unchanged.
  Continue re-sends the handoff through the same recovery limits. Every mutation checks
  `expectedRevision` and dedupes its `actionId`, so a double click or repeated request never sends
  twice. `retry`, `resume` and `reassign` require `acknowledgeRan` when the target is still
  working or already ran, so the Owner sees that before work is sent again.
- `watch.ts`: reads each finished target turn from the host's agent events, so the ledger knows
  what the target said or failed with.
- Delivery goes through `ChordsBotHardening.recoverHandoff`: the same allowlist, Coordinator scope,
  Owner authorization, depth and exchange limits as `handoff_to_bot`, plus the PR #427 handoff gate
  once it lands. `retry` and `reassign` count as a hop in the exchange.

Idea adapted from CopilotKit/OpenBot (MIT) waits/Tasks and Hermes Conduit (MIT) directory; no code
copied. Owner approved retry/pause/continue/reassign without a named source on 2026-12-16.

Tests: `npx vitest run src/features/agent-session/bots/handoff-recovery --maxWorkers=1`.
