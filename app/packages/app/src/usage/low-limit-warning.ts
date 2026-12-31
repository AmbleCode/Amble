import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { formatProviderUsageLabel, formatRunsOutLabel } from "./format";
import { resolveUsageReport } from "./model";
import { usageLowLimit } from "./pace";
import type { UsageReportEntry } from "./types";

// Windows already warned about since the app started; a reset makes a new key.
const warned = new Set<string>();

/**
 * Warns once per limit window when it is nearly spent or forecast to run out. It reads only the
 * reports the caller already holds, so it never asks a provider for more.
 */
export function useLowLimitWarning(
  serverId: string | null,
  reports: readonly UsageReportEntry[],
): void {
  const toast = useOptionalToast();
  const { t } = useTranslation();
  useEffect(() => {
    if (!toast || serverId === null) return;
    const now = Date.now();
    const lines: string[] = [];
    for (const entry of reports) {
      const { windows, forecastAt } = resolveUsageReport(entry, t, now);
      for (const window of windows) {
        const low = usageLowLimit(window, forecastAt, now);
        if (!low) continue;
        // Some providers move the reset time by seconds between reads; the hour is enough.
        const reset = (window.resetsAt ?? "").slice(0, 13);
        const key = `${serverId}:${entry.id}:${window.id}:${reset}`;
        if (warned.has(key)) continue;
        warned.add(key);
        const label = `${entry.sourceLabel} ${formatProviderUsageLabel(window.id, window.label, t)}`;
        const state =
          low.kind === "low"
            ? t("providerUsage.lowLimit.remaining", {
                defaultValue: "{{percent}}% left",
                percent: low.remainingPct,
              })
            : formatRunsOutLabel(low.at, now, t);
        if (state) lines.push(`${label}: ${state}`);
      }
    }
    if (lines.length > 0) {
      toast.show(lines.join("\n"), {
        variant: "warning",
        durationMs: 8_000,
        testID: "usage-low-limit-toast",
      });
    }
  }, [reports, serverId, t, toast]);
}
