import { useEffect } from "react";
import { useHosts } from "@/runtime/host-runtime";
import type { UsageReportEntry } from "../types";
import { buildUsageWidgetSnapshot } from "./snapshot";
import { writeUsageWidgetSnapshot } from "./store";

/**
 * Keeps the iOS Plan limits widget's App Group snapshot up to date with the reports the Usage
 * screen last displayed. Only call while holding a ready list (null leaves the last good snapshot).
 */
export function useUsageWidgetSnapshot(input: {
  serverId: string;
  reports: readonly UsageReportEntry[] | null;
}): void {
  const host = useHosts().find((candidate) => candidate.serverId === input.serverId);
  const hostLabel = host?.label ?? null;
  const { serverId, reports } = input;
  useEffect(() => {
    if (!reports) return;
    const snapshot = buildUsageWidgetSnapshot({ serverId, hostLabel, reports });
    void writeUsageWidgetSnapshot(snapshot);
  }, [hostLabel, reports, serverId]);
}
