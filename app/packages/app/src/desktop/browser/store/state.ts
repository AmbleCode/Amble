// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import { DEFAULT_BROWSER_PROFILE_SLUG, isNamedBrowserProfileSlug } from "../profiles";

export type BrowserViewport =
  | { mode: "responsive" }
  | { mode: "fixed"; width: number; height: number };

export type BrowserRoutingMode = "host" | "local";

export const RESPONSIVE_BROWSER_VIEWPORT: BrowserViewport = { mode: "responsive" };

export interface BrowserRecord {
  profileSlug: string;
  browserId: string;
  url: string;
  title: string;
  isLoading: boolean;
  audioMuted?: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  faviconUrl: string | null;
  lastError: string | null;
  viewport: BrowserViewport;
  /** Named device preset whose pixel ratio, touch and user agent the page is emulating. */
  deviceEmulationId?: string;
  /** Main-approved private viewer session. These browser records are never persisted. */
  profilePartition?: string;
  /** Named ordinary identity; private preview partition grants are separate. */
  profileId?: string;
  /** Agent that opened this tab through browser_new_tab. Absent means a person opened it. */
  createdByAgentId?: string;
  routingMode?: BrowserRoutingMode;
  createdAt: number;
}

export type BrowserRecordPatch = Partial<Omit<BrowserRecord, "browserId" | "createdAt">>;

/** The size a person last chose for an App Preview. It outlives the tab and its browser record. */
export interface RememberedPreviewSize {
  viewport: BrowserViewport;
  /** The device name they picked; null is Custom; absent when they never picked either. */
  presetId?: string | null;
  /** A saved view's own size at the time. Once the view is edited, its new size wins. */
  viewViewport?: BrowserViewport;
}

/** One App Preview, or one named view of it, inside one workspace. */
export interface PreviewSizeScope {
  key: string;
  viewViewport?: BrowserViewport;
}

export interface BrowserIndexState {
  browsersById: Record<string, BrowserRecord>;
  previewSizesByKey?: Record<string, RememberedPreviewSize>;
}

const BrowserViewportSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("responsive") }),
  z.strictObject({
    mode: z.literal("fixed"),
    width: z.number().positive(),
    height: z.number().positive(),
  }),
]);

const BrowserRoutingModeSchema = z.enum(["host", "local"]);

function normalizeProfileSlug(value: string | undefined): string {
  if (!value || value === DEFAULT_BROWSER_PROFILE_SLUG) {
    return DEFAULT_BROWSER_PROFILE_SLUG;
  }
  return isNamedBrowserProfileSlug(value) ? value : DEFAULT_BROWSER_PROFILE_SLUG;
}

const BrowserProfileSlugSchema = z
  .string()
  .refine((value) => value === DEFAULT_BROWSER_PROFILE_SLUG || isNamedBrowserProfileSlug(value))
  .optional()
  .default(DEFAULT_BROWSER_PROFILE_SLUG)
  .catch(DEFAULT_BROWSER_PROFILE_SLUG);

export const BrowserRecordSchema = z.strictObject({
  profileSlug: BrowserProfileSlugSchema,
  browserId: z.string(),
  url: z.string(),
  title: z.string(),
  isLoading: z.boolean(),
  audioMuted: z.boolean().optional().default(false),
  canGoBack: z.boolean(),
  canGoForward: z.boolean(),
  faviconUrl: z.string().nullable(),
  lastError: z.string().nullable(),
  viewport: BrowserViewportSchema.optional().default(RESPONSIVE_BROWSER_VIEWPORT),
  deviceEmulationId: z.string().min(1).max(64).optional(),
  profilePartition: z.string().optional(),
  profileId: z.string().min(1).max(64).optional(),
  createdByAgentId: z.string().min(1).optional(),
  routingMode: BrowserRoutingModeSchema.optional(),
  createdAt: z.number(),
});

const RememberedPreviewSizeSchema = z.strictObject({
  viewport: BrowserViewportSchema,
  presetId: z.string().nullable().optional(),
  viewViewport: BrowserViewportSchema.optional(),
});

export const BrowserIndexStateSchema: z.ZodType<BrowserIndexState> = z.strictObject({
  browsersById: z.record(z.string(), BrowserRecordSchema),
  // A damaged preference must never discard the saved browser tabs with it.
  previewSizesByKey: z.record(z.string(), RememberedPreviewSizeSchema).optional().catch(undefined),
});

export function previewSizeKey(
  serverId: string,
  workspaceId: string,
  viewId?: string | null,
): string {
  return JSON.stringify([serverId, workspaceId, viewId ?? ""]);
}

export function rememberedPreviewSize(
  sizes: Record<string, RememberedPreviewSize> | undefined,
  scope: PreviewSizeScope,
): RememberedPreviewSize | undefined {
  const saved = sizes?.[scope.key];
  if (!saved) return undefined;
  const sameView =
    saved.viewViewport && scope.viewViewport
      ? browserViewportsEqual(saved.viewViewport, scope.viewViewport)
      : saved.viewViewport === scope.viewViewport;
  return sameView ? saved : undefined;
}

export function applyPreviewSizeChoice<S extends BrowserIndexState>(
  state: S,
  scope: PreviewSizeScope,
  choice: { viewport: BrowserViewport; presetId?: string | null },
): S {
  const previous = rememberedPreviewSize(state.previewSizesByKey, scope);
  const presetId = choice.presetId === undefined ? previous?.presetId : choice.presetId;
  return {
    ...state,
    previewSizesByKey: {
      ...state.previewSizesByKey,
      [scope.key]: {
        viewport: normalizeBrowserViewport(choice.viewport),
        ...(presetId === undefined ? {} : { presetId }),
        ...(scope.viewViewport ? { viewViewport: scope.viewViewport } : {}),
      },
    },
  };
}

export function createFixedBrowserViewport(width: number, height: number): BrowserViewport {
  return {
    mode: "fixed",
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

export function normalizeBrowserViewport(value: unknown): BrowserViewport {
  const result = BrowserViewportSchema.safeParse(value);
  return result.success && result.data.mode === "fixed"
    ? createFixedBrowserViewport(result.data.width, result.data.height)
    : RESPONSIVE_BROWSER_VIEWPORT;
}

function browserViewportsEqual(left: BrowserViewport, right: BrowserViewport): boolean {
  return (
    left.mode === right.mode &&
    (left.mode === "responsive" ||
      (right.mode === "fixed" && left.width === right.width && left.height === right.height))
  );
}

export function normalizeBrowserIndexState(value: unknown): BrowserIndexState {
  const result = BrowserIndexStateSchema.safeParse(value);
  return result.success ? result.data : { browsersById: {} };
}

export function trimNonEmpty(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeBrowserUrl(value: string | null | undefined): string {
  const trimmed = trimNonEmpty(value);
  if (!trimmed) {
    return "https://example.com";
  }
  if (/^(localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[\da-fA-F:.]+])(?::\d+)?(?:[/?#]|$)/.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function resolveBrowserRoutingMode(
  record: Pick<BrowserRecord, "routingMode"> | null | undefined,
  isRemoteHost: boolean,
): BrowserRoutingMode {
  if (!isRemoteHost) {
    return "local";
  }
  return record?.routingMode === "local" ? "local" : "host";
}

export function createBrowserRecord(input: {
  browserId: string;
  initialUrl: string | null | undefined;
  routingMode?: BrowserRoutingMode;
  profileSlug?: string;
  now: number;
}): BrowserRecord {
  const url = input.initialUrl == null ? "about:blank" : normalizeBrowserUrl(input.initialUrl);
  return {
    browserId: input.browserId,
    profileSlug: normalizeProfileSlug(input.profileSlug),
    url,
    title: "",
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    faviconUrl: null,
    lastError: null,
    viewport: RESPONSIVE_BROWSER_VIEWPORT,
    audioMuted: false,
    ...(input.routingMode ? { routingMode: input.routingMode } : {}),
    createdAt: input.now,
  };
}

export function applyBrowserPatch<S extends BrowserIndexState>(
  state: S,
  browserId: string,
  patch: BrowserRecordPatch,
): S {
  const normalizedBrowserId = trimNonEmpty(browserId);
  if (!normalizedBrowserId) {
    return state;
  }
  const existing = state.browsersById[normalizedBrowserId];
  if (!existing) {
    return state;
  }

  const nextViewport = patch.viewport
    ? normalizeBrowserViewport(patch.viewport)
    : existing.viewport;
  const nextProfileSlug =
    patch.profileSlug !== undefined
      ? normalizeProfileSlug(patch.profileSlug)
      : existing.profileSlug;
  const nextRecord: BrowserRecord = {
    ...existing,
    ...patch,
    profileSlug: nextProfileSlug,
    viewport: nextViewport,
    url: normalizeBrowserUrl(patch.url ?? existing.url),
  };

  if (
    nextRecord.url === existing.url &&
    nextRecord.profileSlug === existing.profileSlug &&
    nextRecord.title === existing.title &&
    nextRecord.isLoading === existing.isLoading &&
    nextRecord.audioMuted === existing.audioMuted &&
    nextRecord.canGoBack === existing.canGoBack &&
    nextRecord.canGoForward === existing.canGoForward &&
    nextRecord.faviconUrl === existing.faviconUrl &&
    nextRecord.lastError === existing.lastError &&
    nextRecord.profilePartition === existing.profilePartition &&
    nextRecord.profileId === existing.profileId &&
    nextRecord.routingMode === existing.routingMode &&
    nextRecord.deviceEmulationId === existing.deviceEmulationId &&
    browserViewportsEqual(nextRecord.viewport, existing.viewport)
  ) {
    return state;
  }

  return {
    ...state,
    browsersById: {
      ...state.browsersById,
      [normalizedBrowserId]: nextRecord,
    },
  };
}

export function removeBrowserFromIndex<S extends BrowserIndexState>(
  state: S,
  browserId: string,
): S {
  const normalizedBrowserId = trimNonEmpty(browserId);
  if (!normalizedBrowserId) {
    return state;
  }
  if (!state.browsersById[normalizedBrowserId]) {
    return state;
  }
  const next = { ...state.browsersById };
  delete next[normalizedBrowserId];
  return { ...state, browsersById: next };
}

export function sanitizeBrowsersForPersist(state: BrowserIndexState): BrowserIndexState {
  return {
    // Sizes only: a private preview's choice is kept while its record and address are not.
    previewSizesByKey: state.previewSizesByKey ?? {},
    browsersById: Object.fromEntries(
      Object.entries(state.browsersById)
        .filter(([, browser]) => !browser.profilePartition)
        .map(([browserId, browser]) => [
          browserId,
          { ...browser, isLoading: false, lastError: null },
        ]),
    ),
  };
}
