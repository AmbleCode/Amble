import { useEffect } from "react";

/**
 * Log-only timing for Settings. Two kinds of line, both written once and never sent anywhere:
 *
 * 1. Opening Settings, from the entry click to the first body content:
 *      [settings-timing] section=general entry=general entryToBodyMs=8 bodyToShellMs=3 entryToShellMs=11
 *    The body commits before the container lays out, so the line reports the order it saw.
 *
 * 2. Switching sections inside Settings, from the click to the new section's own content state:
 *      [settings-timing] switch=general->providers state=ready switchToContentMs=3120
 *      [settings-timing] switch=general->usage state=failed switchToContentMs=1180
 *      [settings-timing] switch=general->plugins state=left-while-loading switchToLeaveMs=800
 *      [settings-timing] switch=general->chat state=left switchToLeaveMs=90
 *    A section that loads data reports "loading" while it waits, then "ready" or "failed"; a
 *    section with nothing to load is ready on mount. Leaving before it settles logs the leave, so
 *    a slow section is never reported as fast.
 *
 * Neither line can report a stale or cross-visit duration: a mark older than its window is
 * dropped, and a switch only completes for the section it started for. Records section slugs
 * only: no host ids, paths, prompts or settings values. The renderer console is the client's
 * existing log surface; the packaged desktop window shows it in DevTools.
 *
 * Every entry resolves to the first section (General on a split view), so opening is timed by the
 * entry marks and moving between sections by the switch marks. The AI & agents page keeps its
 * tabs in local state rather than the route, so its tab selection marks the switch itself and
 * each tab reports its own content state under the tab name (agentSoftware, usage, ...).
 */
const PREFIX = "[settings-timing]";
const MAX_OPEN_MS = 15_000;
const MAX_SWITCH_MS = 30_000;

export type SectionContentState = "loading" | "ready" | "failed";

/** Sections that report their own content state; every other section is ready on mount. */
export const SELF_REPORTING_SECTIONS: ReadonlySet<string> = new Set([
  "agentSoftware",
  "usage",
  "plugins",
]);

interface SettingsOpenTiming {
  entryAt: number;
  entrySection: string;
  shellAt?: number;
  bodyAt?: number;
  bodySection?: string;
}

interface SettingsSectionSwitch {
  from: string;
  to: string;
  startedAt: number;
  sawLoading: boolean;
}

let open: SettingsOpenTiming | null = null;
let sectionSwitch: SettingsSectionSwitch | null = null;

function now(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function routePath(route: unknown): string {
  if (typeof route === "string") return route;
  if (route && typeof route === "object") {
    const pathname = (route as { pathname?: unknown }).pathname;
    if (typeof pathname === "string") return pathname;
  }
  return "";
}

/** The section a Settings entry opens, from the route it pushes. */
export function settingsSectionForRoute(route: unknown): string {
  const path = routePath(route).split("?")[0]?.replace(/\/+$/, "") ?? "";
  if (path === "/settings") return "list";
  const section = path.startsWith("/settings/") ? path.slice("/settings/".length) : "";
  return section.length > 0 ? section : "list";
}

/** Maps a section's own view kind to a content state without assuming one vocabulary. */
export function sectionContentState(kind: string): SectionContentState {
  if (kind === "ready") return "ready";
  if (kind === "error" || kind === "failed" || kind === "unavailable") return "failed";
  return "loading";
}

/** The moment a Settings entry is activated. Starts one open; nothing logs without it. */
export function markSettingsEntry(route: unknown): void {
  open = { entryAt: now(), entrySection: settingsSectionForRoute(route) };
}

/** The shell's first layout. */
export function markSettingsShell(): void {
  if (!open || now() - open.entryAt > MAX_OPEN_MS) {
    open = null;
    return;
  }
  if (open.shellAt === undefined) open.shellAt = now();
  logWhenComplete();
}

/** The first body content after the saved settings load. */
export function markSettingsBody(section: string): void {
  if (!open || now() - open.entryAt > MAX_OPEN_MS) {
    open = null;
    return;
  }
  if (open.bodyAt === undefined) {
    open.bodyAt = now();
    open.bodySection = section;
  }
  logWhenComplete();
}

function logWhenComplete(): void {
  const timing = open;
  if (!timing || timing.shellAt === undefined || timing.bodyAt === undefined) return;
  open = null;
  const { entryAt, entrySection, shellAt, bodyAt, bodySection } = timing;
  const section = bodySection ?? entrySection;
  const entryToShellMs = Math.round(shellAt - entryAt);
  const entryToBodyMs = Math.round(bodyAt - entryAt);
  // The body commits before the container lays out, so report whichever order happened.
  const phases =
    bodyAt >= shellAt
      ? `entryToShellMs=${entryToShellMs} shellToBodyMs=${Math.round(bodyAt - shellAt)} entryToBodyMs=${entryToBodyMs}`
      : `entryToBodyMs=${entryToBodyMs} bodyToShellMs=${Math.round(shellAt - bodyAt)} entryToShellMs=${entryToShellMs}`;
  console.info(`${PREFIX} section=${section} entry=${entrySection} ${phases}`);
}

/** A section switch inside Settings. Abandons any switch that never settled. */
export function markSectionSwitch(from: string, to: string): void {
  if (sectionSwitch) finishSectionSwitch("left");
  sectionSwitch = { from, to, startedAt: now(), sawLoading: false };
}

/** A section's own content state. Ignored unless it belongs to the pending switch. */
export function reportSectionContent(section: string, state: SectionContentState): void {
  const current = sectionSwitch;
  if (!current || current.to !== section) return;
  if (state === "loading") {
    current.sawLoading = true;
    return;
  }
  finishSectionSwitch(state);
}

/** The person left the section before its content settled. */
export function abandonSectionSwitch(section: string): void {
  const current = sectionSwitch;
  if (!current || current.to !== section) return;
  finishSectionSwitch(current.sawLoading ? "left-while-loading" : "left");
}

function finishSectionSwitch(state: "ready" | "failed" | "left" | "left-while-loading"): void {
  const current = sectionSwitch;
  if (!current) return;
  sectionSwitch = null;
  const elapsed = now() - current.startedAt;
  if (elapsed > MAX_SWITCH_MS) return;
  const timing = state === "ready" || state === "failed" ? "Content" : "Leave";
  console.info(
    `${PREFIX} switch=${current.from}->${current.to} state=${state} ` +
      `switchTo${timing}Ms=${Math.round(elapsed)}`,
  );
}

/** Reports a section's content state from a component, once per state change. */
export function useSectionContentReport(section: string, state: SectionContentState): void {
  useEffect(() => {
    reportSectionContent(section, state);
  }, [section, state]);
}
