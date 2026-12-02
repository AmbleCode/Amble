import { AgentMemoryError } from "../../knowledge-and-memory/project-lessons/index.js";

/** A late injected read may settle, but its continuation cannot publish a result. */
export async function boundedSearch<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal,
): Promise<T> {
  const lifetime = new AbortController();
  const signal = parent ? AbortSignal.any([parent, lifetime.signal]) : lifetime.signal;
  let rejectWait: (reason: unknown) => void = () => undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectWait = reject;
  });
  const abort = () =>
    rejectWait(new AgentMemoryError(parent?.aborted ? "CANCELLED" : "UNAVAILABLE"));
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => lifetime.abort(), 3000);
  try {
    if (signal.aborted) throw new AgentMemoryError("CANCELLED");
    return await Promise.race([operation(signal), aborted]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    lifetime.abort();
  }
}
