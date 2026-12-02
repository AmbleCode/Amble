import type { SettingsRevealIntent } from "./settings-reveal";

interface RevealDestinationView {
  kind: string;
  section?: string;
  serverId?: string | null;
}

/**
 * The destination identity a mounted Settings owner should match against. Every
 * device section is its own routed page, so the routed section is the effective
 * one; a root route resolves to its routed section (general). Host scope is
 * preserved.
 */
export function resolveRevealView(
  view: { kind: string; section?: string; serverId?: string | null },
  routedSection: string,
): RevealDestinationView {
  const isAppDestination = view.kind === "section" || view.kind === "root";
  const isHost = view.kind === "host";
  let section: string | undefined;
  if (isAppDestination) {
    section = view.kind === "root" ? routedSection : view.section;
  } else if (isHost) {
    section = view.section;
  }
  return {
    kind: isAppDestination ? "section" : view.kind,
    section,
    serverId:
      view.kind === "host" || view.kind === "project" || view.kind === "plugin"
        ? view.serverId
        : undefined,
  };
}

/** Whether this view is the request's intended destination (instance scope). */
export function matchesSettingsRevealDestination(
  intent: SettingsRevealIntent,
  view: RevealDestinationView,
): boolean {
  if (intent.kind === "app") {
    return view.kind === "section" && view.section === intent.section;
  }
  return (
    view.kind === "host" && view.section === intent.section && view.serverId === intent.serverId
  );
}

/**
 * Whether a mounted owner may consume a request. An inactive retained screen must
 * not consume, scroll, focus or clear it, even without DOM visibility (native).
 */
export function shouldConsumeSettingsReveal(
  intent: SettingsRevealIntent | null,
  isFocused: boolean,
  view: RevealDestinationView,
): boolean {
  if (!intent) return false;
  if (!isFocused) return false;
  return matchesSettingsRevealDestination(intent, view);
}
