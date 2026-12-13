/**
 * Redacted browser tool diagnostics.
 *
 * Records the command name, an outcome category and the duration of each browser tool call so a
 * "the page did not load" report can be triaged. It never holds a URL, page text, a ref, a browser
 * or workspace id, or a credential: only fields drawn from closed sets, and numbers.
 */

export interface BrowserToolsOperationRecord {
  command: string;
  /** "ok" or the stable error code of the failure. */
  outcome: string;
  durationMs: number;
  at: number;
}

export interface BrowserToolsDiagnosticsSnapshot {
  /** Calls per command and outcome since the broker started. */
  counts: Record<string, number>;
  /** The most recent failures, oldest first. */
  recentFailures: BrowserToolsOperationRecord[];
  slowestMs: number;
}

const MAX_RECENT_FAILURES = 50;
// Both come from closed sets, but a corrupt value must not grow the table without bound.
const MAX_COUNT_KEYS = 256;
const SAFE_LABEL = /^[a-z][a-z0-9_]{0,63}$/;

function label(value: string): string {
  return SAFE_LABEL.test(value) ? value : "other";
}

export class BrowserToolsDiagnostics {
  private readonly counts = new Map<string, number>();
  private readonly failures: BrowserToolsOperationRecord[] = [];
  private slowestMs = 0;

  public constructor(private readonly now: () => number = Date.now) {}

  public record(input: { command: string; outcome: string; startedAt: number }): void {
    const durationMs = Math.max(0, Math.round(this.now() - input.startedAt));
    const command = label(input.command);
    const outcome = label(input.outcome);
    const key = `${command}:${outcome}`;
    if (this.counts.has(key) || this.counts.size < MAX_COUNT_KEYS) {
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    }
    this.slowestMs = Math.max(this.slowestMs, durationMs);
    if (outcome !== "ok") {
      this.failures.push({ command, outcome, durationMs, at: this.now() });
      if (this.failures.length > MAX_RECENT_FAILURES) this.failures.shift();
    }
  }

  public snapshot(): BrowserToolsDiagnosticsSnapshot {
    return {
      counts: Object.fromEntries(this.counts),
      recentFailures: this.failures.map((record) => ({ ...record })),
      slowestMs: this.slowestMs,
    };
  }
}
