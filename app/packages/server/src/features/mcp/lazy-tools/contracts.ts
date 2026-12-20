// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";

export const MAX_TOOL_DEFINITIONS = 500;
export const DEFAULT_BUDGET_CHARS = 12_000;
export const DEFAULT_MAX_VISIBLE_TOOLS = 40;
export const DEFAULT_SEARCH_LIMIT = 5;
export const MAX_TOOL_NAME_CHARS = 100;
export const MAX_DESCRIPTION_CHARS = 2_000;
export const MAX_SCHEMA_CHARS = 16_000;
export const MAX_SERVER_CHARS = 100;
export const MAX_KEYWORDS = 32;
export const MAX_KEYWORD_CHARS = 64;
export const MAX_CATALOG_BUDGET_CHARS = 1_000_000;
export const MAX_JSON_DEPTH = 64;

export const ToolNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_TOOL_NAME_CHARS)
  .regex(/^[a-zA-Z0-9_.:-]{1,100}$/u);

export const ToolServerSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_SERVER_CHARS)
  .regex(/^[^\p{Cc}]+$/u);

export const ToolDescriptionSchema = z.string().trim().max(MAX_DESCRIPTION_CHARS);
export const ToolKeywordSchema = z.string().trim().min(1).max(MAX_KEYWORD_CHARS);

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export interface JsonObject {
  [key: string]: JsonValue;
}

function isPlainRecord(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isJsonValue(value: unknown, ancestors: Set<object>, depth: number): boolean {
  if (value === null) return true;
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object") return false;
  if (depth >= MAX_JSON_DEPTH || ancestors.has(value)) return false;
  const container: object = value;
  ancestors.add(container);
  try {
    if (Array.isArray(container)) {
      for (let index = 0; index < container.length; index += 1) {
        if (!(index in container) || !isJsonValue(container[index], ancestors, depth + 1)) {
          return false;
        }
      }
      return true;
    }
    if (!isPlainRecord(container) || Object.getOwnPropertySymbols(container).length > 0) {
      return false;
    }
    for (const key of Object.keys(container)) {
      if (!isJsonValue(container[key], ancestors, depth + 1)) return false;
    }
    return true;
  } finally {
    ancestors.delete(container);
  }
}

export function isJsonObject(value: unknown): value is JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    return isJsonValue(value, new Set<object>(), 0);
  } catch {
    return false;
  }
}

export function cloneJsonObject(value: JsonObject): JsonObject {
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

function validateJsonObject(value: Record<string, unknown>, context: z.RefinementCtx): void {
  if (!isJsonObject(value)) {
    context.addIssue({
      code: "custom",
      message: "Expected a JSON-serializable object",
    });
  }
}

const JsonObjectRecordSchema = z.record(z.string(), z.unknown());

export const JsonObjectSchema = JsonObjectRecordSchema.superRefine(validateJsonObject).transform(
  (value) => value as JsonObject,
);

export const ToolInputSchemaSchema = JsonObjectRecordSchema.superRefine(validateJsonObject)
  .superRefine((value, context) => {
    if (!isJsonObject(value)) return;
    let serialized: string;
    try {
      serialized = JSON.stringify(value);
    } catch {
      context.addIssue({ code: "custom", message: "inputSchema must be JSON-serializable" });
      return;
    }
    if (serialized.length > MAX_SCHEMA_CHARS) {
      context.addIssue({
        code: "custom",
        message: "inputSchema exceeds " + MAX_SCHEMA_CHARS + " serialized characters",
      });
    }
  })
  .transform((value) => value as JsonObject);

export const ToolDefinitionSchema = z.strictObject({
  name: ToolNameSchema,
  server: ToolServerSchema.optional(),
  description: ToolDescriptionSchema,
  inputSchema: ToolInputSchemaSchema.optional(),
  alwaysLoad: z.boolean().optional(),
  keywords: z.array(ToolKeywordSchema).max(MAX_KEYWORDS).optional(),
});
export type ToolDefinition = z.infer<typeof ToolDefinitionSchema>;

export const CatalogBuildOptionsSchema = z.strictObject({
  budgetChars: z.number().int().min(0).max(MAX_CATALOG_BUDGET_CHARS).default(DEFAULT_BUDGET_CHARS),
  maxVisibleTools: z
    .number()
    .int()
    .min(0)
    .max(MAX_TOOL_DEFINITIONS)
    .default(DEFAULT_MAX_VISIBLE_TOOLS),
  alwaysLoadNames: z.array(ToolNameSchema).max(MAX_TOOL_DEFINITIONS).default([]),
});
export type CatalogBuildOptions = z.infer<typeof CatalogBuildOptionsSchema>;
export type CatalogBuildOptionsInput = z.input<typeof CatalogBuildOptionsSchema>;

export interface VisibleCatalog {
  visible: ToolDefinition[];
  deferred: ToolDefinition[];
  bytes: number;
  overBudget: boolean;
}

export const ToolSearchResultSchema = z.strictObject({
  name: ToolNameSchema,
  description: ToolDescriptionSchema,
  server: ToolServerSchema.optional(),
  score: z.number().nonnegative(),
});
export type ToolSearchResult = z.infer<typeof ToolSearchResultSchema>;

export const ToolSearchOptionsSchema = z.strictObject({
  limit: z.number().int().min(0).max(MAX_TOOL_DEFINITIONS).default(DEFAULT_SEARCH_LIMIT),
});
export type ToolSearchOptions = z.infer<typeof ToolSearchOptionsSchema>;
export type ToolSearchOptionsInput = z.input<typeof ToolSearchOptionsSchema>;

export const LazyToolErrorCodeSchema = z.enum([
  "UNKNOWN_TOOL",
  "DENIED",
  "INVALID_ARGS",
  "NO_EXECUTOR",
]);
export type LazyToolErrorCode = z.infer<typeof LazyToolErrorCodeSchema>;

export const ToolCallRequestSchema = z.strictObject({
  name: ToolNameSchema,
  args: JsonObjectSchema.optional(),
});
export type ToolCallRequest = z.infer<typeof ToolCallRequestSchema>;

export type ToolCallResult =
  | { ok: true; result: unknown }
  | { ok: false; reason: LazyToolErrorCode };

export const ToolCallResultSchema = z.union([
  z.strictObject({ ok: z.literal(true), result: z.unknown() }),
  z.strictObject({ ok: z.literal(false), reason: LazyToolErrorCodeSchema }),
]);
