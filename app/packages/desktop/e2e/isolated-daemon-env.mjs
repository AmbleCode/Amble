import path from "node:path";

// Standalone desktop E2E launchers must not inherit a running Amble profile.
export function createIsolatedDaemonEnv(parentEnv, home, overrides = {}) {
  if (!path.isAbsolute(home)) {
    throw new Error("Desktop E2E daemon home must be absolute");
  }
  return {
    ...Object.fromEntries(
      Object.entries(parentEnv).filter(
        ([key]) => !/^(?:LYRE_|PASEO_)/i.test(key) && key.toUpperCase() !== "ELECTRON_RUN_AS_NODE",
      ),
    ),
    ...overrides,
    AMBLE_HOME: home,
    PASEO_HOME: home,
  };
}
