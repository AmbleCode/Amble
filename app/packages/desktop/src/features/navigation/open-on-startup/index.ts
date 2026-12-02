export { createOpenOnStartupCommandHandlers } from "./commands.js";
export {
  LEGACY_LOGIN_ITEM_VALUE_NAMES,
  LEGACY_WINDOWS_EXECUTABLE,
  LEGACY_WINDOWS_EXECUTABLES,
  PREVIOUS_WINDOWS_EXECUTABLE,
  createWindowsRunKey,
  legacyWindowsExecutablePaths,
  migrateLegacyLoginItem,
  parseRunCommand,
} from "./legacy-login-item.js";
export type { LegacyLoginItemMigration, RunKeyAccess } from "./legacy-login-item.js";
