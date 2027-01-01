/** Reviewed foundation UI owners. This list is not a credential migration policy. */
export const STUDIO_UI_STORAGE_KEYS = [
  "@amble:app-settings",
  "@amble:settings",
  "@amble:settings-migrations",
  "@amble:changes-preferences",
  "@amble:create-agent-preferences",
  // Written by 0.2.8 and earlier. Kept so the first read can copy them, and for a downgrade.
  "@paseo:app-settings",
  "@paseo:settings",
  "@paseo:settings-migrations",
  "@paseo:changes-preferences",
  "diff-wrap-lines",
  "@paseo:create-agent-preferences",
  "workspace-layout-state",
  "panel-state",
  "paseo-drafts",
  "paseo:last-workspace-route-selection",
  "mobile-host-selection",
  "sidebar-collapsed-sections",
  "sidebar-project-workspace-order",
  "sidebar-view",
  "sidebar-group-mode",
  "amble-quick-launcher-groups-v1",
] as const;
const uiKeys = new Set<string>(STUDIO_UI_STORAGE_KEYS);
export const STUDIO_FILE_DRAFT_PREFIX = "amble.file-draft.v1:";
export const STUDIO_MAX_STATE_BYTES = 16 * 1024 * 1024;
export const STUDIO_MAX_VALUE_BYTES = 4 * 1024 * 1024;
export const STUDIO_MAX_ENTRIES = 4096;

export type StudioPersistenceKeyKind = "ui" | "file-draft" | "private-owner";
function bounded(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= max &&
    !Array.from(value).some((character) => character.charCodeAt(0) < 32)
  );
}
function validDraftTuple(tuple: unknown): tuple is [string, string, string] {
  return (
    Array.isArray(tuple) &&
    tuple.length === 3 &&
    bounded(tuple[0], 256) &&
    bounded(tuple[1], 4096) &&
    bounded(tuple[2], 4096)
  );
}
export function classifyStudioPersistenceKey(key: string): StudioPersistenceKeyKind {
  if (uiKeys.has(key)) return "ui";
  if (!key.startsWith(STUDIO_FILE_DRAFT_PREFIX)) return "private-owner";
  if (key.length > 8192) return "private-owner";
  let tuple: unknown;
  try {
    tuple = JSON.parse(key.slice(STUDIO_FILE_DRAFT_PREFIX.length));
  } catch {
    return "private-owner";
  }
  if (!validDraftTuple(tuple)) return "private-owner";
  if (key !== STUDIO_FILE_DRAFT_PREFIX + JSON.stringify(tuple)) return "private-owner";
  const cwd = tuple[1].replace(/\\/gu, "/").replace(/\/$/u, "") || "/";
  let path = tuple[2].replace(/\\/gu, "/");
  const windows = /^[A-Za-z]:\//u.test(cwd);
  if (!windows && !cwd.startsWith("/")) return "private-owner";
  if (cwd.split("/").some((part) => part === "." || part === "..")) return "private-owner";
  if (/^(?:[A-Za-z]:\/|\/)/u.test(path)) {
    const root = cwd === "/" ? "/" : cwd + "/";
    if (!(windows ? path.toLowerCase().startsWith(root.toLowerCase()) : path.startsWith(root)))
      return "private-owner";
    path = path.slice(root.length);
  }
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return "private-owner";
  // Credential-bearing files are not copied into VS Code's public UI-state record.
  // Existing file access and save permissions remain with the authorized editor.
  if (
    parts.some((part) =>
      /^(?:\.env(?:\..*)?|\.ssh|\.aws|credentials?(?:\..*)?|secrets?(?:\..*)?|.*\.(?:pem|key|p12|pfx))$/iu.test(
        part,
      ),
    )
  )
    return "private-owner";
  return "file-draft";
}

export function studioPersistenceError(code: string): Error & { code: string } {
  // Values, file keys and external errors never appear in diagnostics.
  return Object.assign(new Error(code), { code });
}
export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
