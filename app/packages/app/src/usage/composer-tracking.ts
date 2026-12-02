import { usedPercent, type AgentUsageView } from "./model";
import { usageCopy } from "./copy";

/** Presentation only; reports still come from the host's exact-session resolver. */
export interface ComposerUsageTracking {
  contextSelected: boolean;
  windows: Readonly<Record<string, string>>;
  selectContext: () => void;
  selectWindow: (sourceId: string, windowId: string) => void;
}

export function composerWindowId(windows: Readonly<Record<string, string>>, sourceId: string) {
  return Object.hasOwn(windows, sourceId) ? windows[sourceId] : "weekly";
}

/** Whether a usage window is the number the composer indicator currently shows for its source. */
export function isWindowTracked(
  tracking: Pick<ComposerUsageTracking, "contextSelected" | "windows">,
  sourceId: string,
  windowId: string,
): boolean {
  return !tracking.contextSelected && composerWindowId(tracking.windows, sourceId) === windowId;
}

export function composerAccountUsage(
  view: AgentUsageView,
  windows: Readonly<Record<string, string>>,
): { percentage: number | null; accessibilityLabel: string } {
  if (view.kind === "ready") {
    for (const entry of view.reports) {
      if (entry.report.status !== "available") continue;
      const windowId = composerWindowId(windows, entry.sourceId);
      const window = entry.report.windows.find((item) => item.id === windowId);
      if (!window) continue;
      const value = usedPercent(window);
      const percentage =
        value !== null && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
      return {
        percentage,
        accessibilityLabel:
          windowId === "weekly"
            ? usageCopy.weeklyAccountUsage(percentage)
            : usageCopy.composerAccountUsage(entry.sourceLabel, window.label, percentage),
      };
    }
  }
  return {
    percentage: null,
    accessibilityLabel:
      Object.keys(windows).length === 0
        ? usageCopy.weeklyAccountUsage(null)
        : usageCopy.composerUsageUnavailable,
  };
}
