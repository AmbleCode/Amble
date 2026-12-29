/**
 * Native permission prompts the desktop app is showing right now. They live in this process, so the daemon
 * never hears of them; agent keys and pointer are refused while one is open, as they are while any other
 * approval waits, so that an agent cannot answer it.
 */
let open = 0;

export async function withNativeApproval<T>(ask: () => Promise<T>): Promise<T> {
  open += 1;
  try {
    return await ask();
  } finally {
    open -= 1;
  }
}

export function nativeApprovalOpen(): boolean {
  return open > 0;
}
