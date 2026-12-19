// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// Source: shared/historySettings.ts, ported from T3 Code (MIT, Copyright (c) 2026 T3 Tools Inc.)
// packages/contracts/src/settings.ts.
export interface HistorySettings {
  /** Days of saved transcript parses to keep; `null` keeps them all. */
  readonly retentionDays: number | null;
}

export const DEFAULT_RETENTION_DAYS = 90;
