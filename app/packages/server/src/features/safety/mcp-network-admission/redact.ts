import { redactForArchive } from "../secret-redaction/index.js";
import { isSecretEnvName } from "./env.js";

/**
 * Remove credentials from text that may surface an MCP failure: known configured secret values,
 * bearer/basic tokens, common provider token shapes, URL userinfo and secret-named query values.
 * The patterns live in `features/safety/secret-redaction`.
 */
export function redactMcpError(message: string, knownSecrets: readonly string[] = []): string {
  return redactForArchive(message, { knownSecrets });
}

/** Secret-looking values from a server configuration (headers and env), for `redactMcpError`. */
export function mcpConfigSecrets(config: {
  headers?: Record<string, string>;
  env?: Record<string, string>;
}): string[] {
  const values: string[] = [];
  for (const [name, value] of Object.entries(config.headers ?? {})) {
    if (/authorization|key|token|secret|cookie|pass[-_]?phrase/i.test(name))
      values.push(value, value.replace(/^\w+\s+/, ""));
  }
  for (const [name, value] of Object.entries(config.env ?? {})) {
    if (isSecretEnvName(name)) values.push(value);
  }
  return values.filter((value) => value.length >= 4);
}
