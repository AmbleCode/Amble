/**
 * When Amble asks the platform for its store rating sheet.
 *
 * Only a successful live preview asks, and only once the app has been installed
 * for MIN_INSTALL_AGE_MS and has had MIN_SUCCESSFUL_PREVIEWS successful previews.
 * The ask is never made at launch, soon after a failure, or more than once per
 * app version. The platform still decides
 * whether a sheet appears and never says whether it did.
 */
export interface RatingPromptState {
  askedVersion: string | null;
  askedAt: number[];
  /** When this install first ran the prompt code; the install-age clock starts here. */
  installedAt: number | null;
  /** Successful previews so far. One preview that was live and then ended counts once. */
  successfulPreviews: number;
}

export interface RatingPromptDeps {
  version(): string | null;
  now(): number;
  isAppActive(): boolean;
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  /** Resolves false when this install cannot show the platform sheet. */
  isAvailable(): Promise<boolean>;
  request(): Promise<void>;
}

export const QUIET_AFTER_FAILURE_MS = 10 * 60_000;
export const MIN_INSTALL_AGE_MS = 3 * 24 * 60 * 60_000;
export const MIN_SUCCESSFUL_PREVIEWS = 3;
// Apple shows at most three sheets a year; do not spend requests beyond that.
const YEAR_MS = 365 * 24 * 60 * 60_000;
const REQUESTS_PER_YEAR = 3;

function parse(raw: string | null): RatingPromptState {
  let value: Partial<RatingPromptState> = {};
  try {
    if (raw) value = JSON.parse(raw) as Partial<RatingPromptState>;
  } catch {
    // Unreadable history starts over; the per-version limit is rebuilt on the next ask.
  }
  return {
    askedVersion: typeof value.askedVersion === "string" ? value.askedVersion : null,
    askedAt: Array.isArray(value.askedAt) ? value.askedAt.filter(Number.isFinite) : [],
    installedAt: Number.isFinite(value.installedAt) ? (value.installedAt as number) : null,
    successfulPreviews:
      Number.isFinite(value.successfulPreviews) && (value.successfulPreviews as number) > 0
        ? Math.floor(value.successfulPreviews as number)
        : 0,
  };
}

export interface RatingPrompt {
  /** Records the first run, which starts the install-age clock. Safe to call every launch. */
  start(): Promise<void>;
  previewSucceeded(): Promise<void>;
  failed(): void;
}

export function createRatingPrompt(deps: RatingPromptDeps): RatingPrompt {
  let lastFailureAt = Number.NEGATIVE_INFINITY;
  let queue: Promise<void> = Promise.resolve();

  async function save(state: RatingPromptState): Promise<void> {
    await deps.write(JSON.stringify(state));
  }

  async function start(): Promise<void> {
    const state = parse(await deps.read());
    if (state.installedAt !== null) return;
    await save({ ...state, installedAt: deps.now() });
  }

  async function askIfDue(): Promise<void> {
    const state = parse(await deps.read());
    const now = deps.now();
    const version = deps.version();
    // Count the preview first, so it still counts when another rule holds the ask back.
    state.successfulPreviews += 1;
    state.installedAt ??= now;
    await save(state);
    if (state.successfulPreviews < MIN_SUCCESSFUL_PREVIEWS) return;
    if (now - state.installedAt < MIN_INSTALL_AGE_MS) return;
    const recent = state.askedAt.filter((at) => now - at < YEAR_MS);
    if (!version || state.askedVersion === version) return;
    if (recent.length >= REQUESTS_PER_YEAR) return;
    if (now - lastFailureAt < QUIET_AFTER_FAILURE_MS || !deps.isAppActive()) return;
    if (!(await deps.isAvailable())) return;
    // Saved first: if saving fails, do not ask, or the next success would ask again.
    await save({ ...state, askedVersion: version, askedAt: [...recent, now] });
    await deps.request();
  }

  return {
    start: () => {
      queue = queue.then(start).catch(() => undefined);
      return queue;
    },
    previewSucceeded: () => {
      // A rating request must never disturb the work that triggered it, so failures stop here.
      queue = queue.then(askIfDue).catch(() => undefined);
      return queue;
    },
    failed: () => {
      lastFailureAt = deps.now();
    },
  };
}
