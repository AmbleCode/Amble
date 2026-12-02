import {
  DEFAULT_SCHEDULE_GUARD_CONFIG,
  ScheduleGuardError,
  type ScheduleGuardConfig,
} from "./contracts.js";

function assertPositiveInteger(name: keyof ScheduleGuardConfig, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ScheduleGuardError(
      "SCHEDULE_GUARD_CONFIG_INVALID",
      `${name} must be a positive integer`,
      { field: name, value },
    );
  }
}

/** Merges overrides over the defaults and rejects values that would disable a guard. */
export function resolveScheduleGuardConfig(
  overrides: Partial<ScheduleGuardConfig> = {},
): ScheduleGuardConfig {
  const config: ScheduleGuardConfig = { ...DEFAULT_SCHEDULE_GUARD_CONFIG };
  for (const key of Object.keys(config) as Array<keyof ScheduleGuardConfig>) {
    const value = overrides[key];
    if (value !== undefined) config[key] = value;
    assertPositiveInteger(key, config[key]);
  }
  return config;
}
