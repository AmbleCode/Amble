import type {
  HostSectionSlug as AmbleHostSectionSlug,
  SettingsSectionSlug as AmbleSettingsSectionSlug,
} from "@/utils/host-routes";

/**
 * Amble destinations whose routes the shared route table does not carry yet.
 * Rail labels, icons, order and grouping live in `settings-catalog.ts` and
 * `task-groups.ts`; this file owns only the presentation access action.
 */
export type SettingsSectionSlug =
  | AmbleSettingsSectionSlug
  | "shared-apps"
  | "voice"
  | "layout"
  | "pair-device"
  | "dev-validation";
export type HostSectionSlug = AmbleHostSectionSlug | "orchestration";

/** Presentation gates only; the host remains the authorization boundary. */
export const SETTINGS_ACTION_PERMISSIONS = {
  devicePreferences: [],
  /**
   * This device's own recovery surface for a computer: Overview, connection
   * status, remote wake, reconnect, forget and re-pair. Never role-gated, so a
   * sleeping computer keeps its recovery actions for every grant, including an
   * unknown one. Administration inside these pages is gated separately.
   */
  computerRecovery: [],
  hostAdministration: ["daemon.manage"],
  projects: ["workspace.read", "workspace.write"],
} as const;
export type SettingsAction = keyof typeof SETTINGS_ACTION_PERMISSIONS;

/**
 * An unknown grant (no live handshake permissions and no cached level) is not
 * allowed: every action that requires a permission stays closed. Actions with
 * no requirement (device preferences, computer recovery) remain available.
 */
export function allowsSettingsAction(
  permissions: readonly string[] | null | undefined,
  action: SettingsAction,
): boolean {
  return SETTINGS_ACTION_PERMISSIONS[action].every((permission) =>
    permissions?.includes(permission),
  );
}

/** All aliases and deep links have an explicit owner; new destinations must choose one. */
export const HOST_SETTINGS_ACTIONS = {
  daemon: "computerRecovery",
  "service-connections": "hostAdministration",
  performance: "hostAdministration",
  // Each row gates itself; a viewer without administration keeps the read-only rows.
  permissions: "computerRecovery",
  devices: "computerRecovery",
  projects: "projects",
  workspaces: "projects",
  ai: "hostAdministration",
  tools: "hostAdministration",
  orchestration: "hostAdministration",
  "amble-tools": "hostAdministration",
  // Open to every grant: a Bot's tools and skills and this device's Bot backups live here. The
  // page shows the computer's own Bot settings only with hostAdministration.
  bots: "devicePreferences",
  skills: "hostAdministration",
  providers: "hostAdministration",
  "model-connections": "hostAdministration",
  omniroute: "hostAdministration",
  mcp: "hostAdministration",
  usage: "hostAdministration",
  terminals: "hostAdministration",
  containers: "hostAdministration",
  explore: "hostAdministration",
  plugins: "hostAdministration",
  addons: "hostAdministration",
  integrations: "hostAdministration",
  experiments: "devicePreferences",
  "remote-desktop": "computerRecovery",
  simulators: "hostAdministration",
  voice: "hostAdministration",
  "agent-profiles": "hostAdministration",
} as const satisfies Record<HostSectionSlug, SettingsAction>;

export function allowsHostSettingsDestination(
  permissions: readonly string[] | null | undefined,
  section: HostSectionSlug,
): boolean {
  return allowsSettingsAction(permissions, HOST_SETTINGS_ACTIONS[section]);
}
