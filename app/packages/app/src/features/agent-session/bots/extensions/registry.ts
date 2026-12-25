import type {
  ChordsContribution,
  ChordsThemeTokens,
  ChordsPanel,
  ChordsBadge,
  ChordsExportFormat,
  ChordsEditorBlock,
} from "@amble/plugin/client/chords";

export interface ChordsPluginOwner {
  readonly serverId: string;
  readonly pluginId: string;
}
export interface ChordsEntry {
  readonly key: string;
  readonly generation: number;
  readonly owner: ChordsPluginOwner;
  readonly contribution: ChordsContribution;
  readonly signal: AbortSignal;
}
export type ChordsDiagnostic =
  | "CHORDS_EXTENSION_INVALID"
  | "CHORDS_EXTENSION_COLLISION"
  | "CHORDS_EXTENSION_FAILED"
  | "CHORDS_EXTENSION_STOPPED";
const icons = new Set(["Sparkles", "List", "FileText", "Check", "Info", "Settings", "Download"]);
const colorKeys = new Set([
  "background",
  "surface1",
  "foreground",
  "foregroundMuted",
  "border",
  "interactionHighlight",
]);
const radiusKeys = new Set(["borderRadius.md", "borderRadius.lg"]);
const idPattern = /^[a-z][a-z0-9-]{0,63}$/;
function invalid(): never {
  throw new Error("CHORDS_EXTENSION_INVALID");
}
function text(value: unknown, maximum = 160): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximum;
}

export function validateChordsTokens(tokens: ChordsThemeTokens): ChordsThemeTokens {
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens)) invalid();
  for (const [key, value] of Object.entries(tokens)) {
    if (colorKeys.has(key)) {
      // Hex only: no url(), CSS variables, expressions or arbitrary style injection.
      if (
        typeof value !== "string" ||
        !/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)
      )
        invalid();
    } else if (radiusKeys.has(key)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 32)
        invalid();
    } else invalid();
  }
  return Object.freeze({ ...tokens });
}

function requireComponent(value: unknown): void {
  if (typeof value === "function") return;
  if (typeof value === "object" && value && "$$typeof" in value) return;
  invalid();
}
function validatePanel(c: ChordsPanel): void {
  if (!["page", "space"].includes(c.location)) invalid();
  requireComponent(c.Component);
}
function validateBadge(c: ChordsBadge): void {
  if (
    !text(c.text) ||
    !["bot-row", "overview"].includes(c.location) ||
    (c.botId !== undefined && !text(c.botId))
  )
    invalid();
}
function validateExport(c: ChordsExportFormat): void {
  if (
    !/^[a-z0-9]{1,12}$/.test(c.extension) ||
    !/^[\w.+-]+\/[\w.+-]+$/.test(c.mimeType) ||
    typeof c.convert !== "function"
  )
    invalid();
}
function validateBlock(c: ChordsEditorBlock): void {
  if (!idPattern.test(c.command) || !text(c.description) || !text(c.markdown, 32000)) invalid();
}
function normalize(c: ChordsContribution): ChordsContribution {
  if (
    !c ||
    typeof c.id !== "string" ||
    !idPattern.test(c.id) ||
    (c.order !== undefined && !Number.isFinite(c.order))
  )
    invalid();
  if (c.kind !== "theme" && c.kind !== "badge" && !text(Reflect.get(c, "label"))) invalid();
  if (c.kind !== "theme" && c.kind !== "settings-section" && !icons.has(Reflect.get(c, "icon")))
    invalid();
  switch (c.kind) {
    case "quick-action":
      if (!text(c.promptDraft, 32000)) invalid();
      break;
    case "settings-section":
      requireComponent(c.Component);
      break;
    case "panel":
      validatePanel(c);
      break;
    case "badge":
      validateBadge(c);
      break;
    case "export-format":
      validateExport(c);
      break;
    case "editor-block":
      validateBlock(c);
      break;
    case "theme":
      return Object.freeze({ ...c, tokens: validateChordsTokens(c.tokens) });
    default:
      invalid();
  }
  return Object.freeze({ ...c });
}

/** Installation-scoped registrations, not another plugin loader or host service. */
export class ChordsContributionRegistry {
  private generation = 0;
  private entries = new Map<string, ChordsEntry>();
  private controllers = new Map<ChordsEntry, AbortController>();
  private listeners = new Set<() => void>();
  private snapshot: readonly ChordsEntry[] = [];
  constructor(
    private readonly report: (code: ChordsDiagnostic, owner: ChordsPluginOwner) => void = (code) =>
      console.warn(code),
  ) {}
  getSnapshot = (): readonly ChordsEntry[] => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  register(owner: ChordsPluginOwner, contribution: ChordsContribution): () => void {
    if (!text(owner.serverId, 256) || !text(owner.pluginId, 256)) invalid();
    const normalized = normalize(contribution);
    const key = JSON.stringify([owner.serverId, owner.pluginId, normalized.kind, normalized.id]);
    if (this.entries.has(key)) throw new Error("CHORDS_EXTENSION_COLLISION");
    const controller = new AbortController();
    const entry = Object.freeze({
      key,
      generation: ++this.generation,
      owner: Object.freeze({ ...owner }),
      contribution: normalized,
      signal: controller.signal,
    });
    this.entries.set(key, entry);
    this.controllers.set(entry, controller);
    this.publish();
    return () => {
      if (this.entries.get(key) !== entry) return;
      this.entries.delete(key);
      this.controllers.delete(entry);
      controller.abort();
      this.publish();
    };
  }
  isActive(entry: ChordsEntry): boolean {
    return this.entries.get(entry.key) === entry && !entry.signal.aborted;
  }
  fail(entry: ChordsEntry): void {
    if (!this.isActive(entry)) return;
    this.controllers.get(entry)?.abort();
    this.publish();
    // Diagnostic observers must not break unrelated contributions either.
    try {
      this.report("CHORDS_EXTENSION_FAILED", entry.owner);
    } catch {
      /* isolated observer */
    }
  }
  async run<T>(
    entry: ChordsEntry,
    action: () => T | Promise<T>,
    signal?: AbortSignal,
  ): Promise<{ value: T } | null> {
    if (!this.isActive(entry) || signal?.aborted) return null;
    try {
      const value = await action();
      return this.isActive(entry) && !signal?.aborted ? { value } : null;
    } catch {
      if (!signal?.aborted) this.fail(entry);
      return null;
    }
  }
  private publish(): void {
    this.snapshot = [...this.entries.values()]
      .filter((e) => !e.signal.aborted)
      .sort(
        (a, b) =>
          (a.contribution.order ?? 0) - (b.contribution.order ?? 0) ||
          a.owner.pluginId.localeCompare(b.owner.pluginId) ||
          a.contribution.id.localeCompare(b.contribution.id) ||
          a.key.localeCompare(b.key),
      );
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* one subscriber cannot block the others */
      }
    }
  }
}
