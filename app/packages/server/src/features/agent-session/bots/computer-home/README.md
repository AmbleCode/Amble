# Computer home

Host-side contract and persistence module for a Bot's durable computer home, inspired by
Rakazo's durable per-bot computer (elie222/rakazo, Apache-2.0; see NOTICE).

**Status: not wired yet.** This package defines pure contracts, state transitions and a
host-private JSON store only. No sandbox provider, daemon RPC, screen broker, Electron main
process or UI calls it yet. It ships no new dependencies and changes no existing behavior.

## Concepts

- **Portable home checkpoint** (`HomeCheckpoint`): a bounded snapshot of a Bot computer's
  text files plus its browser identity. Limits are 500 files, 256 KiB per file and 2 MiB in
  total. File keys must be safe relative paths: forward slashes only, no absolute path, no
  backslash, no drive letter or colon, no empty, `.` or `..` segments. Paths are rejected
  rather than rewritten. Each save advances a positive integer `generation`.
- **Team vs Private** (`HomeMode`): a team home shares its checkpoint files and its
  deterministic browser profile key across every Bot using the same `homeId`. A private
  home isolates the browser key by `homeId` and `botId`, and only restores private
  checkpoints for the same `homeId` (and the same `botId` when supplied). A team home only
  restores team checkpoints.
- **Browser carryover with generation fencing**: `browserProfileKeyForHome(homeId, mode,
botId?)` is deterministic. `acceptBrowserCheckpoint(current, incoming)` accepts an
  incoming browser identity only when the `homeId` and `profileKey` match, the generation
  matches, and `checkpointVersion` is strictly greater. Older generations, mismatched
  generations, and replayed or stale checkpoint versions are refused with a reason.
- **Single-actor screen/execution lease** (`ScreenLeaseState`): at most one actor (a Bot or
  a user) holds the screen at a time. `acquireBot` succeeds when the lease is idle or
  already held by the same Bot, and refuses when a user or another Bot holds it. Every
  transition is pure, returns a new state and increments `revision` on change.
- **User takeover and reobserve**: `takeOverByUser` replaces any Bot holder with a user
  holder, bumps `revision` and records the displaced Bot in `mustReobserve`.
  `assertBotScreenAction` refuses Bot actions with `USER_CONTROL` while a user holds the
  lease, or `REOBSERVE_REQUIRED` until `markBotReobserved` clears that Bot. `releaseUser`
  clears the user and may add more Bots to the reobserve set. `renewUser` refreshes user
  activity; `expireIdleUser` releases an idle user lease at 60 seconds by default. The
  displaced Bot remains in the reobserve set and must observe again before acting.
- **Host-private store** (`createComputerHomeStore(directory)`): one JSON file per
  `homeId` under a SHA-256 hashed filename, written with a unique temp file and atomic
  rename, `0700` directory and `0600` file modes, serialised per store instance, bounded
  in size and strictly parsed through `HomeCheckpointSchema`. `load` returns `null` for a
  missing, corrupt, oversized or mismatched file.

## Files

| File           | Contents                                                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts.ts` | Zod schemas and types, path validation, profile key derivation, browser checkpoint generation fence, error codes.                               |
| `home.ts`      | `checkpointFiles`, `createHomeCheckpoint`, `restoreHomeCheckpoint`.                                                                             |
| `lease.ts`     | Screen lease state, `acquireBot`, `takeOverByUser`, `assertBotScreenAction`, `releaseUser`, `markBotReobserved`, `expireIdleUser`, `renewUser`. |
| `store.ts`     | `createComputerHomeStore` atomic JSON store.                                                                                                    |
| `index.ts`     | Public exports.                                                                                                                                 |
| `home.test.ts` | Unit coverage for paths, bounds, mode isolation, fencing, lease transitions and store round-trip.                                               |

## Integration hooks (future work)

- **Computer provider lifecycle**: before a Bot run, load the latest checkpoint with
  `store.load(homeId)`, check restore rules with `restoreHomeCheckpoint` and materialise the
  files and browser profile in the sandbox using `browserProfileKeyForHome`. After the run,
  capture the sandbox's text files and browser identity, call `createHomeCheckpoint` with
  `previous` (or an applied generation), fence browser state with
  `acceptBrowserCheckpoint`, then `store.save(homeId, checkpoint)`.
- **Screen broker**: before every Bot screen or execution action, ensure the Bot holds the
  lease with `acquireBot` and call `assertBotScreenAction`. On user input call
  `takeOverByUser`, then `renewUser` while the user is active. On user hand-back call
  `releaseUser` with the affected Bots, or let the host clock run `expireIdleUser`
  (default 60 s). After `REOBSERVE_REQUIRED`, the Bot must take a fresh screen observation
  and the broker calls `markBotReobserved` before allowing further actions.
- **Host wiring**: a future host integration should own a single store instance per host
  data directory, schedule idle expiration, and expose no raw filesystem path to Bots.
