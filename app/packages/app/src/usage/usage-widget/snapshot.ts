// The Plan limits Home Screen widget's snapshot, adapted from UsageWidgetFeed.swift and
// UsageWidget.swift in Hermes Conduit (MIT, Copyright (c) 2026 kaishi00,
// github.com/kaishi00/hermes-conduit). Modified by Amble: built from Settings > Usage reports
// and written to the app group for the iOS widget extension to read.
import type { UsageReportEntry, UsageWindow } from "../types";

/** Kept in sync with `widgets/ios/PlanLimitsWidget.swift` and the widget target kind. */
export const USAGE_WIDGET_KIND = "AmblePlanLimits";
export const USAGE_WIDGET_FILE = "plan-limits-widget.json";
export const USAGE_WIDGET_SCHEMA_VERSION = 1;
export const USAGE_WIDGET_MAX_PROVIDERS = 2;
export const USAGE_WIDGET_MAX_WINDOWS = 3;

export interface UsageWidgetWindow {
  id: string;
  label: string;
  /** 0 through 100. */
  usedPct: number;
  /** Milliseconds since 1970, or null when the provider gives no reset. */
  resetsAtMs: number | null;
}

export interface UsageWidgetProvider {
  id: string;
  title: string;
  account: string | null;
  planLabel: string | null;
  windows: UsageWidgetWindow[];
}

export interface UsageWidgetSnapshot {
  schemaVersion: typeof USAGE_WIDGET_SCHEMA_VERSION;
  updatedAtMs: number;
  serverId: string;
  hostLabel: string | null;
  link: string;
  providers: UsageWidgetProvider[];
}

function finitePct(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, value));
}

function windowUsedPct(window: UsageWindow): number | null {
  const used = finitePct(window.usedPct);
  if (used !== null) return used;
  const remaining = finitePct(window.remainingPct);
  return remaining === null ? null : 100 - remaining;
}

function resetMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function widgetLink(serverId: string): string {
  return `amble:///settings/hosts/${encodeURIComponent(serverId)}/usage`;
}

/**
 * The providers worth a Home Screen row: those with reported, available windows, in Settings >
 * Usage order, capped to what the widget family can show. Balances and detail rows are left to
 * the full Settings page.
 */
export function buildUsageWidgetSnapshot(input: {
  serverId: string;
  hostLabel?: string | null;
  reports: readonly UsageReportEntry[];
  now?: number;
}): UsageWidgetSnapshot {
  const updatedAtMs = input.now ?? Date.now();
  const providers: UsageWidgetProvider[] = [];
  for (const entry of input.reports) {
    if (providers.length >= USAGE_WIDGET_MAX_PROVIDERS) break;
    if (entry.report.status !== "available") continue;
    const windows: UsageWidgetWindow[] = [];
    for (const window of entry.report.windows) {
      if (windows.length >= USAGE_WIDGET_MAX_WINDOWS) break;
      const usedPct = windowUsedPct(window);
      if (usedPct === null) continue;
      windows.push({
        id: window.id,
        label: window.shortLabel?.trim() || window.label,
        usedPct,
        resetsAtMs: resetMs(window.resetsAt),
      });
    }
    if (windows.length === 0) continue;
    const account = entry.account?.label?.trim() || null;
    const planLabel = entry.report.planLabel?.trim() || null;
    providers.push({
      id: entry.id,
      title: entry.sourceLabel,
      account,
      planLabel,
      windows,
    });
  }
  return {
    schemaVersion: USAGE_WIDGET_SCHEMA_VERSION,
    updatedAtMs,
    serverId: input.serverId,
    hostLabel: input.hostLabel?.trim() || null,
    link: widgetLink(input.serverId),
    providers,
  };
}
