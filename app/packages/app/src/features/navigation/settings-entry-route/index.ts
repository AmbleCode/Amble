import { buildSettingsRoute, buildSettingsSectionRoute } from "@/utils/host-routes";

type SettingsEntryRoute =
  | ReturnType<typeof buildSettingsRoute>
  | ReturnType<typeof buildSettingsSectionRoute>;

/**
 * The Settings destination an entry opens. A split view opens its first section directly:
 * `/settings` renders a redirect screen that draws nothing until its effect runs, so entering
 * through it paints an empty frame before Settings appears. A phone keeps the Settings list.
 */
export function resolveSettingsEntryRoute(input: { isCompact: boolean }): SettingsEntryRoute {
  return input.isCompact ? buildSettingsRoute() : buildSettingsSectionRoute("general");
}
