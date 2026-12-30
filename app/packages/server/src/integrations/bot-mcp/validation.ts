import { createRequire } from "node:module";
import type { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { redactSecrets } from "../../features/safety/secret-redaction/index.js";

const require = createRequire(import.meta.url);

/** Bounded canonical JSON, also rejects prototypes/accessors and non-JSON inputs before schema validation. */
export function botsJson(value: unknown, maxBytes = 16384): string {
  let nodes = 0;
  function copy(input: unknown, depth: number): unknown {
    if (++nodes > 2048 || depth > 16) throw new Error("BOT_CONNECTIONS_LIMIT");
    if (input === null || typeof input === "boolean") return input;
    if (typeof input === "string") {
      if (input.length > maxBytes) throw new Error("BOT_CONNECTIONS_LIMIT");
      return input;
    }
    if (typeof input === "number" && Number.isFinite(input)) return input;
    if (Array.isArray(input)) return input.map((item) => copy(item, depth + 1));
    if (
      !input ||
      typeof input !== "object" ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(input))
    )
      throw new Error("BOT_CONNECTIONS_INVALID");
    const output: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(input).sort()) {
      if (["__proto__", "prototype", "constructor"].includes(key))
        throw new Error("BOT_CONNECTIONS_INVALID");
      const descriptor = Object.getOwnPropertyDescriptor(input, key);
      if (!descriptor || !("value" in descriptor)) throw new Error("BOT_CONNECTIONS_INVALID");
      output[key] = copy(descriptor.value, depth + 1);
    }
    return output;
  }
  const text = JSON.stringify(copy(value, 0));
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new Error("BOT_CONNECTIONS_LIMIT");
  return text;
}

/** Untrusted remote schemas never fetch references, execute regexes or poison an SDK $id cache. */
export function assertBotsToolArguments(schemaText: string, args: Record<string, unknown>): void {
  const schema = JSON.parse(botsJson(JSON.parse(schemaText), 32768)) as Record<string, unknown>;
  if (schema.type !== "object") throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
  const keywords = new Set([
    "type",
    "title",
    "description",
    "default",
    "examples",
    "enum",
    "const",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "minItems",
    "maxItems",
    "uniqueItems",
    "minLength",
    "maxLength",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "multipleOf",
    "minProperties",
    "maxProperties",
    "allOf",
    "anyOf",
    "oneOf",
    "not",
    "if",
    "then",
    "else",
    "dependencies",
    "contains",
    "definitions",
    "$schema",
    "readOnly",
    "writeOnly",
    "deprecated",
  ]);
  const inspectObjectChildren = (key: string, value: unknown): void => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
    for (const child of Object.values(value))
      if (!(key === "dependencies" && Array.isArray(child))) inspect(child);
  };
  const inspect = (node: unknown): void => {
    if (typeof node === "boolean") return;
    if (!node || typeof node !== "object" || Array.isArray(node))
      throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
    for (const [key, value] of Object.entries(node)) {
      if (!keywords.has(key)) throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
      if (
        key === "$schema" &&
        ![
          "http://json-schema.org/draft-07/schema#",
          "http://json-schema.org/draft-07/schema",
        ].includes(String(value))
      )
        throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
      if (["properties", "definitions", "dependencies"].includes(key)) {
        inspectObjectChildren(key, value);
      } else if (
        ["allOf", "anyOf", "oneOf"].includes(key) ||
        (key === "items" && Array.isArray(value))
      ) {
        if (!Array.isArray(value)) throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
        for (const child of value) inspect(child);
      } else if (
        ["additionalProperties", "items", "contains", "not", "if", "then", "else"].includes(key)
      )
        inspect(value);
    }
  };
  inspect(schema);
  // Use the installed MCP SDK's actual JSON Schema validator, without coercion or invented defaults.
  // Ajv loads with the first validation, not with the daemon.
  const { Ajv } = require("ajv") as typeof import("ajv");
  const sdk =
    require("@modelcontextprotocol/sdk/validation/ajv") as typeof import("@modelcontextprotocol/sdk/validation/ajv");
  const validator = new sdk.AjvJsonSchemaValidator(
    new Ajv({
      strict: false,
      validateSchema: true,
      allErrors: false,
      coerceTypes: false,
      useDefaults: false,
      removeAdditional: false,
    }),
  ).getValidator(schema as Parameters<AjvJsonSchemaValidator["getValidator"]>[0]);
  const input = JSON.parse(botsJson(args));
  if (!validator(input).valid) throw new Error("BOT_CONNECTIONS_INVALID");
}

export function botsSecretValues(config: McpServerConfig): string[] {
  const values =
    config.type === "stdio" ? Object.values(config.env ?? {}) : Object.values(config.headers ?? {});
  return [
    ...new Set(
      values
        .flatMap((secret) => {
          const token = secret.replace(/^Bearer\s+/i, "");
          return [
            secret,
            token,
            encodeURIComponent(secret),
            encodeURIComponent(token),
            Buffer.from(token).toString("base64"),
          ];
        })
        .filter(Boolean),
    ),
  ].sort((a, b) => b.length - a.length);
}
export const containsBotsSecret = (text: string, config: McpServerConfig) =>
  botsSecretValues(config).some((secret) => text.includes(secret));
export function redactBotsSecrets(text: string, config: McpServerConfig) {
  for (const secret of botsSecretValues(config)) text = text.split(secret).join("[redacted]");
  return redactSecrets(text);
}
