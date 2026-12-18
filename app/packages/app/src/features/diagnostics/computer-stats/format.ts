/*
 * Adapted from plugins/host-monitor in a31521424/paseo-kit (Apache-2.0), Copyright (c) 2026-present
 * banbxio. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${UNITS[unit]}`;
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** "0%", "0.4%", "37%": one decimal below 10, so a nearly idle host does not read as zero. */
export function formatPercent(percent: number): string {
  const value = Math.min(Math.max(percent, 0), 100);
  if (value < 0.05) return "0%";
  // 9.95 and up would print as "10.0"; keep the text within the "100%" slot.
  if (value < 9.95) return `${value.toFixed(1)}%`;
  return `${Math.round(value)}%`;
}
