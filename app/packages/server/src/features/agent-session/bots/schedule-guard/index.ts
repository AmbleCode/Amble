// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export { DEFAULT_SCHEDULE_GUARD_CONFIG, MINUTE_MS, ScheduleGuardError } from "./contracts.js";
export type { ScheduleGuardConfig, ScheduleGuardErrorCode } from "./contracts.js";
export { resolveScheduleGuardConfig } from "./config.js";
export { assertCadenceAllowed, evaluateCadenceFloor } from "./cadence-floor.js";
export type { CadenceFloorPorts, CadenceFloorResult, ParsedCron } from "./cadence-floor.js";
export { createCadenceFloorPorts } from "./default-ports.js";
export {
  assertEnabledCapAllowed,
  countEnabledSchedules,
  evaluateEnabledCap,
} from "./enabled-cap.js";
export type { EnabledCapInput, EnabledCapResult } from "./enabled-cap.js";
export {
  INITIAL_FAILURE_STREAK,
  parseFailureStreakState,
  recordRunOutcome,
  resetFailureStreak,
} from "./failure-fatigue.js";
export type {
  FailureStreakState,
  FatigueDecision,
  FatigueResult,
  RunOutcome,
} from "./failure-fatigue.js";
export { resolveMissedWindow } from "./missed-window.js";
export type { MissedWindowResult } from "./missed-window.js";
export { assessSweeperHealth, beatSweeper, recordSweep } from "./sweeper-heartbeat.js";
export type {
  BeatResult,
  SweeperHealth,
  SweeperHeartbeatRecord,
  SweeperHeartbeatStore,
} from "./sweeper-heartbeat.js";
export {
  ScheduleBotsCoordinator,
  ScheduleDeferredError,
  isResponsibilitySchedule,
  isSkippedWindowRun,
} from "./schedule-coordinator.js";
export type {
  ScheduleBotsCoordinatorHost,
  ScheduleBotsWakeObserver,
  ScheduleResponsibilityAdmission,
  ScheduleResponsibilityLease,
  SkippedScheduleWindow,
} from "./schedule-coordinator.js";

// Host adapter for the schedule service (moved out of server/schedule, ADR-0345 move M1).
export { createChordsScheduleGuard, createFileChordsScheduleGuardStore } from "./chords-guard.js";
export type {
  ChordsSchedulePolicyRecord,
  ChordsScheduleGuardOptions,
  ChordsScheduleGuardStore,
  ManualRunInitiator,
  ScheduleChordsGuard,
} from "./chords-guard.js";
