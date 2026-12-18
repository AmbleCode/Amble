import { z } from "zod";
import type { OAuthContentAdapter } from "./content.js";
import { GOOGLE_ADAPTER } from "./google/index.js";
import { MICROSOFT_ADAPTER } from "./microsoft/index.js";

/** Reviewed read-only adapters. A provider without one stays status-only. */
const CONTENT_ADAPTERS: readonly OAuthContentAdapter[] = [GOOGLE_ADAPTER, MICROSOFT_ADAPTER];

export function findContentAdapter(providerId: string): OAuthContentAdapter | null {
  return CONTENT_ADAPTERS.find((adapter) => adapter.providerIds.includes(providerId)) ?? null;
}

/** Operation names a provider exposes; empty means status-only. */
export function contentOperations(providerId: string): readonly string[] {
  const adapter = findContentAdapter(providerId);
  return adapter ? Object.keys(adapter.operations) : [];
}

function paramFields(schema: z.ZodTypeAny): { name: string; required: boolean }[] {
  if (!(schema instanceof z.ZodObject)) return [];
  return Object.entries(schema.shape as Record<string, z.ZodTypeAny>).map(([name, field]) => ({
    name,
    required: !field.safeParse(undefined).success,
  }));
}

function signature(operation: string, schema: z.ZodTypeAny): string {
  const fields = paramFields(schema).map((field) =>
    field.required ? field.name : `${field.name}?`,
  );
  return `${operation}(${fields.join(", ")})`;
}

/** Each operation with its params, from the schema that validates it. `?` marks an optional one. */
export function contentOperationSignatures(providerId: string): readonly string[] {
  const adapter = findContentAdapter(providerId);
  if (!adapter) return [];
  return Object.entries(adapter.operationsFor(providerId)).map(([operation, schema]) =>
    signature(operation, schema),
  );
}

/** What to tell the agent about params that did not validate: field names only, never values. */
export function invalidParamsMessage(
  adapter: OAuthContentAdapter,
  providerId: string,
  operation: string,
  params: unknown,
): string | null {
  const schema = adapter.operationsFor(providerId)[operation];
  if (!schema) return null;
  const given = typeof params === "object" && params !== null ? params : {};
  const missing = paramFields(schema)
    .filter((field) => field.required && !Object.hasOwn(given, field.name))
    .map((field) => field.name);
  return [
    missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "The request parameters are invalid.",
    `Expected ${signature(operation, schema)}.`,
  ].join(" ");
}
