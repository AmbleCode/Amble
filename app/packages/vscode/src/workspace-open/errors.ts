/** Safe, single-line rendering of a host-supplied message. */
export function sanitizeHostText(value: unknown, max = 300): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = Array.from(value)
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** User-facing failure text. Never includes credentials; the host's own text is shown. */
export function describeRegisterFailure(error: unknown, path: string, hostLabel: string): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? sanitizeHostText((error as { code?: unknown }).code, 64)
      : undefined;
  if (code === "AMBLE_HOST_UNTRUSTED" || code === "AMBLE_STUDIO_CONNECTION_UNTRUSTED")
    return "Trust this workspace before opening it in Amble (AMBLE_WORKSPACE_OPEN_UNTRUSTED).";
  const reason =
    error instanceof Error ? sanitizeHostText(error.message) : sanitizeHostText(String(error));
  const hint =
    " A remote host can only open folders that exist on its own computer, so this folder must exist there too.";
  const end = reason && !/[.!?]$/.test(reason) ? "." : "";
  return `Amble on ${hostLabel} could not open ${path}${reason ? `: ${reason}` : "."}${end}${hint} (AMBLE_WORKSPACE_OPEN_FAILED)`;
}
