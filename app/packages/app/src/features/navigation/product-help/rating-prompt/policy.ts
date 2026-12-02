/**
 * When Amble asks the platform for its store rating sheet.
 *
 * Only a successful live preview asks. The ask is never made at launch, soon
 * after a failure, or more than once per app version. The platform still decides
 * whether a sheet appears and never says whether it did.
 */
export interface RatingPromptState {
  askedVersion: string | null;
  askedAt: number[];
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
  };
}

export interface RatingPrompt {
  previewSucceeded(): Promise<void>;
  failed(): void;
}

export function createRatingPrompt(deps: RatingPromptDeps): RatingPrompt {
  let lastFailureAt = Number.NEGATIVE_INFINITY;
  let queue: Promise<void> = Promise.resolve();

  async function askIfDue(): Promise<void> {
    const state = parse(await deps.read());
    const now = deps.now();
    const version = deps.version();
    const recent = state.askedAt.filter((at) => now - at < YEAR_MS);
    if (!version || state.askedVersion === version) return;
    if (recent.length >= REQUESTS_PER_YEAR) return;
    if (now - lastFailureAt < QUIET_AFTER_FAILURE_MS || !deps.isAppActive()) return;
    if (!(await deps.isAvailable())) return;
    // Saved first: if saving fails, do not ask, or the next success would ask again.
    await deps.write(JSON.stringify({ askedVersion: version, askedAt: [...recent, now] }));
    await deps.request();
  }

  return {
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
