import { appliedSecrets } from "./registry.js";
import { redactSecrets, type RedactOptions } from "./redact.js";

export { REDACTED, containsPassphrase, redactSecrets } from "./redact.js";
export type { RedactOptions } from "./redact.js";
export { SecretValueRegistry, appliedSecrets, secretFragments } from "./registry.js";

/**
 * Redact for a sink that archives text (diagnostics, audit rows, telemetry): credential-named URL
 * query values are masked too, and values registered by `appliedSecrets` are removed.
 */
export function redactForArchive(text: string, options: Omit<RedactOptions, "urls"> = {}): string {
  return appliedSecrets.redact(redactSecrets(text, { ...options, urls: true }));
}
export { redactingLogOptions } from "./log-options.js";
