// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * Test-only trace of the places that can drop a workspace from the client directory.
 * It does nothing unless a browser test sets `globalThis.__AMBLE_DIRECTORY_TRACE__`.
 */
export function traceDirectory(label: string, detail?: Record<string, unknown>): void {
  if ((globalThis as { __AMBLE_DIRECTORY_TRACE__?: boolean }).__AMBLE_DIRECTORY_TRACE__ !== true) {
    return;
  }
  const stack = (new Error().stack ?? "").split("\n").slice(2, 9).join(" | ");
  console.warn(`[directory-trace] ${label} ${JSON.stringify(detail ?? {})} ${stack}`);
}
