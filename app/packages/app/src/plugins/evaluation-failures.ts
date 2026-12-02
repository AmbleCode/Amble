interface FailureIdentity {
  bundle: string;
  version: string;
}
type Failure = FailureIdentity & {
  hash: string;
  attempts: number;
  skipped: number;
  retryAt: number | null;
};

// This is a cache index, not a trust decision. Exact content comparison guards collisions.
function contentHash(bundle: string): string {
  let hash = 2166136261;
  for (let index = 0; index < bundle.length; index++)
    hash = Math.imul(hash ^ bundle.charCodeAt(index), 16777619);
  return `${bundle.length}:${(hash >>> 0).toString(16)}`;
}

export function unsupportedPluginRuntime(error: unknown): boolean {
  return (
    error instanceof EvalError &&
    /unsafe-eval|content security policy|code generation.*disallowed/i.test(error.message)
  );
}

function transient(error: unknown): boolean {
  return error instanceof Error && (error.name === "NetworkError" || error.name === "TimeoutError");
}

/** Failed content is retained only while its catalog entry remains installed on this host. */
export class PluginEvaluationFailures {
  private readonly failures = new Map<string, Failure>();
  constructor(private readonly now: () => number = () => performance.now()) {}

  skip(key: string, identity: FailureIdentity): boolean {
    const failure = this.failures.get(key);
    if (!failure) return false;
    if (
      failure.hash !== contentHash(identity.bundle) ||
      failure.bundle !== identity.bundle ||
      failure.version !== identity.version
    ) {
      this.failures.delete(key);
      return false;
    }
    if (failure.retryAt !== null && this.now() >= failure.retryAt) return false;
    failure.skipped++;
    console.debug(`[Plugins] Skipped unchanged failed bundle ${key}`, {
      skippedCount: failure.skipped,
      attempts: failure.attempts,
    });
    return true;
  }

  record(key: string, identity: FailureIdentity, error: unknown): void {
    const previous = this.failures.get(key);
    const attempts = (previous?.attempts ?? 0) + 1;
    this.failures.set(key, {
      ...identity,
      hash: contentHash(identity.bundle),
      attempts,
      skipped: previous?.skipped ?? 0,
      retryAt: transient(error)
        ? this.now() + Math.min(300_000, 1000 * 2 ** Math.min(attempts - 1, 9))
        : null,
    });
    if (!previous) console.warn(`[Plugins] Failed to evaluate ${key}`, error);
    else
      console.debug(`[Plugins] Failed to evaluate ${key}`, {
        attempts,
        skippedCount: previous.skipped,
      });
  }

  delete(key: string): void {
    this.failures.delete(key);
  }
}
