// Temporarily hidden by owner 2026-10-27; restore by setting true.
// Gates only the separate "Orchestration" row in the Settings sidebar and compact list.
// The Orchestration tab inside AI & agents, the /settings/.../orchestration route,
// settings search and every stored orchestration value are untouched.
const ORCHESTRATION_SETTINGS_ENTRY_ENABLED = false;

export function isOrchestrationSettingsEntryEnabled(): boolean {
  return ORCHESTRATION_SETTINGS_ENTRY_ENABLED;
}
