// Where a shared Bots screen is, as a `/dots` link. Today's links (`?specialist=`, `?space=&page=`
// and the in-document `#/spaces/…` form) keep their meaning through `readBotsLocation`; a shared
// screen adds `?view=<screen>` and its own parameters, which older releases ignore.
import { readBotsLocation, type BotsLocation } from "../../../model";

/** The shared screens a link can open, by their route names. */
export const SHARED_VIEWS = [
  "bots",
  "conversations",
  "notifications",
  "approvals",
  "needs-you",
  "rules",
  "routines",
  "routine",
  "routine-form",
  "memory",
  "skills",
  "skill",
  "skill-form",
  "connections",
  "connection",
  "browse-apps",
  "plugins",
  "bot",
  "bot-activity",
  "bot-setup",
  "conversation",
  "conversation-info",
  "new-bot",
  "new-conversation",
] as const;

export type SharedView = (typeof SHARED_VIEWS)[number];

export interface SharedLocation {
  view: SharedView;
  params: Readonly<Record<string, string>>;
}

/** Parameters a shared screen may not use: today's `/dots` links and the preview switch own them. */
export const RESERVED_PARAMS = ["view", "space", "page", "specialist", "ui"] as const;

const VIEWS = new Set<string>(SHARED_VIEWS);

export type HrefParams = Record<string, string | number | boolean | string[] | undefined | null>;
export type Href = string | { pathname: string; params?: HrefParams };

/**
 * The shared screen a route path names, or null for a route Amble does not offer (sign-in,
 * organizations, saved logins, the computer screen and other declined places). Route groups such
 * as `(tabs)` are not part of the name.
 */
export function viewOfPath(pathname: string): SharedView | null {
  const segments = pathname
    .split(/[?#]/)[0]!
    .split("/")
    .map((segment) => segment.replace(/^\((.+)\)$/, "$1"))
    .filter((segment) => segment && segment !== "tabs" && segment !== "index");
  const name = segments.at(-1) ?? "bots";
  return VIEWS.has(name) ? (name as SharedView) : null;
}

function paramsOf(params: HrefParams | undefined, query: URLSearchParams): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [key, value] of query) found[key] = value;
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null) continue;
    found[key] = Array.isArray(value) ? value.join(",") : String(value);
  }
  return found;
}

/** The shared location an href names, or null when Amble does not offer that place. */
export function locationOfHref(href: Href): SharedLocation | null {
  const pathname = typeof href === "string" ? href : href.pathname;
  const view = viewOfPath(pathname);
  if (!view) return null;
  const query = new URLSearchParams(pathname.includes("?") ? pathname.split("?")[1] : "");
  const params = paramsOf(typeof href === "string" ? undefined : href.params, query);
  for (const reserved of RESERVED_PARAMS) {
    if (reserved in params) throw new Error(`DOTS_SHARED_PARAM_RESERVED:${reserved}`);
  }
  return { view, params };
}

/** The `/dots` link for a shared location; parameters sorted so one place has one link. */
export function sharedLocationHref(location: SharedLocation): string {
  const query = new URLSearchParams({ view: location.view });
  for (const key of Object.keys(location.params).sort()) query.set(key, location.params[key]!);
  return `/dots?${query.toString()}`;
}

export type ReadLocation =
  | { kind: "shared"; location: SharedLocation }
  | { kind: "bots"; location: BotsLocation };

/** What a `/dots` link opens: a shared screen, or today's Bot, Space or page. */
export function readSharedLocation(href: string): ReadLocation | null {
  const existing = readBotsLocation(href);
  if (existing) return { kind: "bots", location: existing };
  try {
    const url = new URL(href, "https://song.invalid");
    if (url.pathname !== "/dots") return null;
    const view = url.searchParams.get("view");
    if (!view || !VIEWS.has(view)) return null;
    const params: Record<string, string> = {};
    for (const [key, value] of url.searchParams) {
      if (!(RESERVED_PARAMS as readonly string[]).includes(key)) params[key] = value;
    }
    return { kind: "shared", location: { view: view as SharedView, params } };
  } catch {
    return null;
  }
}
