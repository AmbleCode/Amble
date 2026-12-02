import type { JsonValue } from "@getpaseo/protocol/agent-types";

/** One side of a preview screen on its own. */
export type UnifiedPreviewMode = "script" | "native";

/**
 * How one preview screen presents the app. `both` is the wide split; compact
 * layouts reveal it as a two-option sub-switch over the same two children.
 */
export type PreviewLayout = "script" | "native" | "both";

/** The side a compact `both` layout is currently showing. */
export type PreviewSide = UnifiedPreviewMode;

/**
 * Which sides this tab has already started on its own. It is one-shot per side:
 * the flag is written before the start runs, so a restored tab, a switch back or a
 * second mount never restarts an app the person stopped.
 */
export interface PreviewAutoStarted {
  script?: true;
  native?: true;
}

/**
 * The preview-tab state both sides of a unified preview screen share. The layout is
 * the person's choice and is persisted once made; until then the screen reveals what
 * detection finds. The identifiers are allocated once, on first use, and kept:
 * changing layout must never stop a native app or mint a second guest.
 */
export interface UnifiedPreviewState {
  /** The saved layout choice, or null while the person has not chosen one. */
  layout: PreviewLayout | null;
  /** Independent native preview identity. Absent until Native is first shown. */
  nativePreviewId?: string;
  /** Script guest for a preview screen that opened as a native one. */
  scriptBrowserId?: string;
  /**
   * This screen has shown Native at least once. A host that predates independent
   * native previews keeps its single legacy selection and never gets an identity,
   * so this flag is what keeps that child mounted when the person returns to
   * Script rather than dropping the running app.
   */
  nativeSelected: boolean;
  autoStarted: PreviewAutoStarted;
}

const PREVIEW_LAYOUT_KEY = "previewLayout";
/** COMPAT(previewMode): superseded by previewLayout on 2026-10-02, remove after 2027-04-02. */
const PREVIEW_MODE_KEY = "previewMode";
const NATIVE_PREVIEW_ID_KEY = "nativePreviewId";
const SCRIPT_BROWSER_ID_KEY = "scriptBrowserId";
const NATIVE_SELECTED_KEY = "nativeSelected";
const AUTO_STARTED_KEY = "autoStarted";

function asStateObject(state: JsonValue | undefined): Record<string, JsonValue> {
  return state && typeof state === "object" && !Array.isArray(state)
    ? (state as Record<string, JsonValue>)
    : {};
}

/** A stored layout that is not one of the three arrangements is not a choice; ignore it. */
export function parsePreviewLayout(value: unknown): PreviewLayout | null {
  return value === "script" || value === "native" || value === "both" ? value : null;
}

/** COMPAT(previewMode): a tab saved before the split arrived maps onto its layout. */
function layoutFromStoredMode(value: unknown): PreviewLayout | null {
  return parseUnifiedPreviewMode(value);
}

/** A stored mode that is not one of the two single sides is not a choice; ignore it. */
export function parseUnifiedPreviewMode(value: unknown): UnifiedPreviewMode | null {
  return value === "script" || value === "native" ? value : null;
}

function readId(state: Record<string, JsonValue>, key: string): string | undefined {
  const value = state[key];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

/** Anything other than an explicit `true` was never consumed. */
function readAutoStarted(state: Record<string, JsonValue>): PreviewAutoStarted {
  const stored = state[AUTO_STARTED_KEY];
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  const flags = stored as Record<string, JsonValue>;
  const result: PreviewAutoStarted = {};
  if (flags.script === true) result.script = true;
  if (flags.native === true) result.native = true;
  return result;
}

/**
 * Reads the persisted layout, identities and one-shot auto-start flags. A screen
 * with no stored layout reports `null` so its owner can reveal detection instead of
 * committing the person to Script or Native.
 */
export function readUnifiedPreviewState(state: JsonValue | undefined): UnifiedPreviewState {
  const stored = asStateObject(state);
  const nativePreviewId = readId(stored, NATIVE_PREVIEW_ID_KEY);
  const scriptBrowserId = readId(stored, SCRIPT_BROWSER_ID_KEY);
  return {
    layout:
      parsePreviewLayout(stored[PREVIEW_LAYOUT_KEY]) ??
      layoutFromStoredMode(stored[PREVIEW_MODE_KEY]),
    nativeSelected: stored[NATIVE_SELECTED_KEY] === true || Boolean(nativePreviewId),
    autoStarted: readAutoStarted(stored),
    ...(nativePreviewId ? { nativePreviewId } : {}),
    ...(scriptBrowserId ? { scriptBrowserId } : {}),
  };
}

function withEntry(
  state: JsonValue | undefined,
  key: string,
  value: JsonValue,
): Record<string, JsonValue> {
  return { ...asStateObject(state), [key]: value };
}

export function withUnifiedPreviewLayout(
  state: JsonValue | undefined,
  layout: PreviewLayout,
): Record<string, JsonValue> {
  return asStateObject(state)[PREVIEW_LAYOUT_KEY] === layout
    ? asStateObject(state)
    : withEntry(state, PREVIEW_LAYOUT_KEY, layout);
}

export function withUnifiedPreviewNativeId(
  state: JsonValue | undefined,
  previewId: string,
): Record<string, JsonValue> {
  return withEntry(state, NATIVE_PREVIEW_ID_KEY, previewId);
}

export function withUnifiedPreviewScriptBrowserId(
  state: JsonValue | undefined,
  browserId: string,
): Record<string, JsonValue> {
  return withEntry(state, SCRIPT_BROWSER_ID_KEY, browserId);
}

/** Records that this screen owns a Native child, whether or not it has an identity. */
export function withNativeSelected(
  state: JsonValue | undefined,
  selected: boolean,
): Record<string, JsonValue> {
  return withEntry(state, NATIVE_SELECTED_KEY, selected);
}

/**
 * Records that a side has consumed its one automatic start. Written before the
 * start runs, so a reload, a restored tab or a second mount cannot replay it.
 */
export function withAutoStarted(
  state: JsonValue | undefined,
  side: keyof PreviewAutoStarted,
): Record<string, JsonValue> {
  const current = readAutoStarted(asStateObject(state));
  if (current[side]) return asStateObject(state);
  return withEntry(state, AUTO_STARTED_KEY, { ...current, [side]: true });
}
