// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Keep the on-device diagnostic useful without displaying paths, URLs or long tokens.
export function formatStartupError(error: unknown): string {
  let name = "Error";
  let message = "";
  try {
    if (error && typeof error === "object") {
      const candidate = error as { name?: unknown; message?: unknown };
      if (typeof candidate.name === "string") name = candidate.name;
      if (typeof candidate.message === "string") message = candidate.message;
    } else if (typeof error === "string") {
      message = error;
    }
  } catch {
    return "Error details unavailable";
  }

  const safeName =
    /^(?:Error|TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError)$/.test(name)
      ? name
      : "Error";
  const safeMessage = message
    .split(/[\r\n]/, 1)[0]
    .replace(/https?:\/\/\S+/gi, "[URL]")
    .replace(/file:\/\/\S+/gi, "[path]")
    .replace(/(?:\/[\w.-]+){2,}(?:\/[\w.%-]+)*/g, "[path]")
    .replace(/\b[A-Za-z]:\\(?:[^\s\\]+\\)*[^\s\\]+/g, "[path]")
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\b(?:token|password|secret|key|authorization)\s*[:=]\s*\S+/gi, "[credential]")
    .replace(/[A-Za-z0-9+/_=-]{40,}/g, "[redacted]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 180);
  return safeMessage ? `${safeName}: ${safeMessage}` : safeName;
}
