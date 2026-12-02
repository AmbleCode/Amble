import type { ZodType, ZodTypeAny } from "zod";
import {
  CONTENT_MAX_ITEMS,
  ContentRequestError,
  fetchJson,
  statusError,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";

export const GRAPH_BASE_URL = "https://graph.microsoft.com/v1.0";
const MAX_RESPONSE_BYTES = 1048576;
const REQUEST_TIMEOUT_MS = 15000;

export type MicrosoftHandler = (request: ContentRequest) => Promise<ConnectionsReadOutcome>;

export interface MicrosoftAdapterPart {
  readonly providerIds: readonly string[];
  readonly operations: Readonly<Record<string, ZodTypeAny>>;
  readonly handlers: Readonly<Record<string, MicrosoftHandler>>;
}

export function parseParams<T>(schema: ZodType<T>, params: unknown): T {
  const result = schema.safeParse(params);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue && issue.path.length > 0 ? issue.path.join(".") : "params";
    throw new ContentRequestError(
      "invalid_input",
      `Invalid ${path}: ${issue?.message ?? "check the request."}`,
    );
  }
  return result.data;
}

function clampLimit(value: number | undefined): number {
  if (value === undefined) return CONTENT_MAX_ITEMS;
  return Math.min(Math.max(value, 1), CONTENT_MAX_ITEMS);
}

export function resolveLimit(maxResults: number | undefined): number {
  return clampLimit(maxResults);
}

/** Bound both the request and the rendered text at the adapter ceiling. */
export function take<T>(items: readonly T[], limit: number): T[] {
  return items.slice(0, clampLimit(limit));
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ContentRequestError("failed", "The service returned an unexpected response.");
  }
  return value as Record<string, unknown>;
}

export function recordFrom(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

export function arrayFrom(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

export function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readRecord(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  return recordFrom(record[key]);
}

export function readArray(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown>[] | undefined {
  const value = arrayFrom(record[key]);
  if (!value) return undefined;
  return value.map((item) => asRecord(item));
}

/** Graph collections are `{ value: [...] }`; anything else is a shape failure. */
export function asCollection(payload: unknown): Record<string, unknown>[] {
  const collection = readArray(asRecord(payload), "value");
  if (!collection) {
    throw new ContentRequestError("failed", "The service returned an unexpected response.");
  }
  return collection;
}

export async function graphGet(request: ContentRequest, path: string): Promise<unknown> {
  return fetchJson(
    request.fetchImpl,
    `${GRAPH_BASE_URL}${path}`,
    request.accessToken,
    request.signal,
  );
}

/**
 * Bounded raw-text GET for endpoints that return HTML or plain text. Mirrors
 * `fetchJson`'s time, size and redirect rules without parsing JSON.
 */
export async function graphGetText(request: ContentRequest, path: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  request.signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await request.fetchImpl(`${GRAPH_BASE_URL}${path}`, {
      method: "GET",
      redirect: "error",
      headers: {
        authorization: `Bearer ${request.accessToken}`,
        accept: "text/html, text/plain;q=0.9, application/xml;q=0.8, */*;q=0.1",
      },
      signal: controller.signal,
    });
    if (!response.ok) throw statusError(response.status);
    const reader = response.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch (error) {
    if (error instanceof ContentRequestError) throw error;
    if (controller.signal.aborted) {
      throw new ContentRequestError("failed", "The service request timed out.");
    }
    throw new ContentRequestError("failed", "The service request failed.");
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", abort);
  }
}

/** OData string literal for `$search` and `search(q=...)` values. */
export function doubleQuoted(value: string): string {
  return `"${value.replace(/"/g, " ")}"`;
}

export function singleQuoted(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function joinLines(lines: readonly string[]): string {
  return lines.join("\n");
}

export function joinBlocks(blocks: readonly string[]): string {
  return blocks.join("\n\n");
}

/** `{ emailAddress: { name, address } }` as readable text. */
export function formatAddress(value: unknown): string {
  const email = recordFrom(recordFrom(value)?.emailAddress);
  const name = email ? readString(email, "name") : undefined;
  const address = email ? readString(email, "address") : undefined;
  if (name && address) return `${name} <${address}>`;
  return name ?? address ?? "Unknown";
}

/** Graph date-time objects carry `dateTime` plus an optional `timeZone`. */
export function formatDateTime(value: unknown): string {
  const record = recordFrom(value);
  if (!record) return "Unknown time";
  const dateTime = readString(record, "dateTime");
  const timeZone = readString(record, "timeZone");
  if (dateTime && timeZone) return `${dateTime} (${timeZone})`;
  return dateTime ?? timeZone ?? "Unknown time";
}

export function formatScalar(value: unknown): string | undefined {
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}
