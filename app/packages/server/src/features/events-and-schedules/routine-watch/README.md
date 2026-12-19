# Routine watch

Host-side deterministic change-watcher for scheduled routines. A routine tick submits the
current snapshot and an optional filter; the module decides whether a model run is worth
starting, and persists tracked items so repeated ticks do not re-report the same change.

This module is **not yet wired to the schedule runner** or RPC/UI.

## Semantics

- `normalizeWatchSnapshot(current)` trims each line, removes blanks and duplicates, sorts lines
  for a stable diff, and keeps a bounded snapshot (65,536 chars). `current: null`/blank is empty.
- Filters run first, before any model call. `contains` is OR across its case-insensitive terms;
  `equals` is a case-insensitive whole-text match after trimming. When both are present, both
  must pass. `matchesWatchFilter(null, text)` matches everything.
- If the filter rejects the snapshot, the result is `{ shouldRunModel: false, reason:
  "filtered-out" }` and the previous snapshot is left untouched.
- An unchanged snapshot returns `reason: "unchanged"` with no model call.
- The first non-empty snapshot returns `reason: "first-run"` with all items and records them.
- A changed snapshot reports only items whose SHA-256 fingerprint is not already tracked within
  the TTL. If every item was already reported it returns `reason: "already-reported"` (or
  `"no-new-items"` when the snapshot is now empty) and skips the model.
- Tracked items expire after `TRACKED_TTL_MS` (30 days) and the list is bounded to
  `MAX_TRACKED_ITEMS` (500), keeping the most recently reported items.
- Store files are host-private JSON keyed by a SHA-256 of the watch id, written atomically with
  restrictive modes, and reject traversal-like ids.

## Integration hook

Call `service.evaluate(watchId, { current, filter })` during a routine tick before creating an
agent run. Only create the run when `shouldRunModel` is true, and pass `items` to the prompt.
The service serializes concurrent evaluations for the same watch id and persists the new state.

## Provenance

Adapted from Rakazo (`elie222/rakazo`, Apache-2.0). Implementation is original Amble code; see
root `NOTICE` and `legal/licenses/rakazo-Apache-2.0.txt`.
