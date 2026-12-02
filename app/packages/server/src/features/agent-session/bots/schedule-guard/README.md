# Song (Chords) schedule guard rails

Pure, dependency-injected policy for Chords bot schedules, with MIT-licensed work, Copyright (c) 2026 CopilotKit,
routines. Apart from `schedule-coordinator.ts` and `chords-guard.ts` (the host adapters below), nothing here
reads a store, starts a timer or imports a service; the public entry is `index.ts`.
Wired into the scheduler through `chords-guard.ts` (below), the host adapter that
`server/schedule/service.ts` takes as an option; it lived in that directory until 2026-11-27.

| Guard                               | Entry point                                                                | Result                                                        |
| ----------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Interval floor (default 15 min)     | `evaluateCadenceFloor` / `assertCadenceAllowed`                            | `allowed` \| `rejected` (`below-floor`) \| `unanalyzable`     |
| Enabled cap (default 20 per owner)  | `evaluateEnabledCap` / `assertEnabledCapAllowed` / `countEnabledSchedules` | `allowed` \| `rejected` (`cap-reached`)                       |
| Failure fatigue (pause at 10)       | `recordRunOutcome`, `resetFailureStreak`, `parseFailureStreakState`        | next state + `none` \| `notify-first-failure` \| `auto-pause` |
| Missed windows (skip, never replay) | `resolveMissedWindow`                                                      | `on-time` \| `skipped` with the next cursor                   |
| Sweeper heartbeat                   | `beatSweeper`, `assessSweeperHealth`                                       | `idle` \| `healthy` \| `stalled`                              |

`resolveScheduleGuardConfig(overrides)` merges `DEFAULT_SCHEDULE_GUARD_CONFIG` and
rejects non-positive-integer values. Errors are `ScheduleGuardError` with a `code`
(`SCHEDULE_GUARD_*`) and numeric `details`.

## Behavior notes

- **Cadence floor.** `every` is compared directly. Cron is analyzed, not sampled:
  minimum gap between the hour x minute slots in a day, plus the midnight wrap only
  when two consecutive calendar days can both match (month, day-of-month and
  day-of-week are combined with AND, as `computeNextRunAt` does). With a stored
  `timezone` it also scans the real next-run sequence around each DST change in the
  next 400 days, because a fall-back repeats a wall hour and can squeeze two runs
  together (`0,50 1 * * *` in `America/New_York` is 10 minutes apart on the fold).
  The time zone itself is never altered; an offending cadence is rejected, never
  rounded up. `at` always passes (one run). Unparseable cron is `unanalyzable`; the
  existing `validateScheduleCadence` still owns the validation message.
- **Failure fatigue.** First failure after a success (or ever) notifies once;
  failures 2-9 are silent; the 10th returns `auto-pause` (one final notice). A success
  or `resetFailureStreak()` (resume / edit-and-enable) clears the count. A threshold of
  1 pauses without a first-failure notice. Persist `FailureStreakState` with the
  schedule; absent state parses as a fresh streak.
- **Missed windows.** A due recurring run later than `missedWindowToleranceMs` (default 5 min)
  is skipped. `nextRunAt` is the first slot after `now` (not after the missed slot). The host
  records the skip visibly (see the owner note below); this module only decides.
- **Heartbeat.** `idle` when nothing is enabled; `stalled` when something is enabled
  and the last beat is older than `sweeperStaleAfterMs` (default 3 min) or missing.
  `beatSweeper` returns a failed save instead of throwing, so scheduling is never
  broken by the status record.

Owner-confirmed (2026-11-02): (a) revocation stops running isolated bots, because ended
authority outranks never-move-mid-task; (b) handoff stays enabled at depth 1 and 3 per run;
(c) missed recurring windows stay skipped, but never silently: each skip adds a `failed` run-history
entry with error `SCHEDULE_WINDOW_SKIPPED: ...` (the wire status set is unchanged; it does not count
toward `maxRuns` or failure fatigue) and one notice per batch of consecutive skips is posted in the
bot's conversation. One-shots still run late.

## Host adapter

`ScheduleBotsCoordinator` (`schedule-coordinator.ts`) holds the Bots-side state the
`ScheduleService` should not own: the Chords guard, Song dispatch admission,
responsibility wake leases and the wake observer. The service constructs it with a
narrow host interface (`ScheduleBotsCoordinatorHost`) for the few schedule
operations it still owns, so the class keeps only an import and call sites.
Behaviour, error codes, event order and lease disposal are unchanged from the
earlier in-service implementation.

## Integration points (wired)

Deviations: a deferral because the bot was busy or Song dispatch was paused is never a missed
window, and a one-shot (`at`) always runs, late if need be. Failure streaks and the heartbeat
are sidecar files under `<paseoHome>/song/schedule-guard`. An audit-store failure fails the run
but is not counted toward auto-pause.

All in `app/packages/server/src/server/schedule/service.ts` unless noted. Apply the
guards only when the target is a Chords agent (`BotsRuntimeService.isSongAgent`,
see `song-runtime/schedule-admission.ts`); ordinary Amble schedules are unchanged.
Use `createCadenceFloorPorts()` for production ports.

1. **Create** (`create` / `createScheduleRecord`, ~L715-760; `createOrReplace`, ~L774)
   and the Chords same-agent schedule in `create_bot`: call
   `assertCadenceAllowed` then `assertEnabledCapAllowed` (count via
   `countEnabledSchedules`, `isOwnedChordsSchedule` supplied by the caller).
2. **Update** (`update`, ~L1006-1040): re-run `assertCadenceAllowed` on the merged
   cadence (after `mergeScheduleCadenceTimezone`, so the stored time zone is kept).
   Pass `excludeScheduleId` for the cap, and only check the cap when the update
   enables a paused schedule.
3. **Resume** (`resume`, ~L979): `assertEnabledCapAllowed`, then
   `resetFailureStreak()`.
4. **Claim** (`claimDueRun`, ~L1476, after `allowsDueDispatch`): call
   `resolveMissedWindow`. On `skipped`, write `nextRunAt` and return without a run,
   history entry or notice. `advanceNextRunAtPast` (~L101) already fast-forwards the
   cursor after a run, but today an overdue slot still runs once.
5. **Run completion** (the block ending ~L1600): feed the run status to
   `recordRunOutcome`. `notify-first-failure` / `auto-pause` map to the existing
   notification owner; `auto-pause` calls the ordinary pause path and writes the
   final notice. Manual runs (`params.manual`) should not count toward the streak.
6. **Tick** (`start`, ~L692 interval): call `beatSweeper` each tick with a
   file-backed `SweeperHeartbeatStore`; the Chords status surface calls
   `assessSweeperHealth` with the owner's enabled count. Where the streak and
   heartbeat records live (schedule store field vs `song-runtime` persistence) is a
   wiring decision.

Existing schedules are grandfathered by the host adapter. On first install the
guard persists every current schedule id in `policy.json`; those ids are exempt
from the cadence floor on update, the enabled-cap check on resume, missed-window
skipping and failure fatigue. They still receive `schedule.run` audit rows. A
restart keeps the first-install list, so schedules created later stay guarded.
Non-Bot schedules are outside every limit. This is deliberately wider than the
original create/update-only note, because switching the guard on must not pause,
disable or reject a schedule that was already running.

## Tests

`npx vitest run src/features/agent-session/bots/schedule-guard/<file> --bail=1` from
`app/packages/server`: `cadence-floor.test.ts` (real cron parser and DST),
`schedule-guard.test.ts` (config, cap, fatigue, missed windows, heartbeat).
