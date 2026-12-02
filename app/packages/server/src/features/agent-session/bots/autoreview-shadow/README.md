# Auto-review shadow mode

Observe and record only (ADR-0180, record `docs/implementation/stage8-autoreview-20261122.md`). It never allows, denies, holds or
changes an action, calls no model and shows nothing in the UI.

- Off unless `AMBLE_BOT_AUTOREVIEW_SHADOW=1` on the host. No Settings entry, wire field or capability.
- `computer-actions/service.ts` calls `shadow.observeComputerAction` once per policy-judged action with the gate's own inputs
  (not awaited, ignored, frozen policy copy).
- `verdict.ts` re-runs `evaluateComputerAction` and returns `would_allow | would_deny | would_ask` plus the deciding rule index.
- `log.ts` is a separate append-only, hash-chained file (`shadow.log`) with an anchor (`head.json`). `chain.ts` verifies it.
- `service.ts` keeps per-Bot counters (observed actions, days elapsed) and `read(access)`, Owner only and not yet mounted on any
  request.

What the hash chain does not prove: anyone who can write both files can forge both. It is tamper evidence against edits that do
not recompute the chain and the anchor, not a signature and not a security boundary.

Tests: `log.test.ts` (tamper detection), `service.test.ts` (verdicts, counters, authorization, no secrets, bounds, restart,
hidden by default, disposal), `../computer-actions/shadow-effect.test.ts` (real outcomes identical with the observer off, on and
misbehaving).
