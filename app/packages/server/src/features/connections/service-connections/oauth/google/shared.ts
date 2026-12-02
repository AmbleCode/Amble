import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  ContentRequestError,
  statusError,
  type ConnectionsReadOutcome,
} from "../content.js";

/** Same bound as the JSON reader; export bodies arrive as plain text. */
const MAX_RESPONSE_BYTES = 1048576;
const REQUEST_TIMEOUT_MS = 15000;

export interface GoogleService {
  readonly providerId: string;
  readonly operations: Readonly<Record<string, GoogleOperation>>;
}

export interface GoogleOperation {
  readonly schema: z.ZodTypeAny;
  readonly execute: (context: GoogleExecuteContext) => Promise<ConnectionsReadOutcome>;
}

export interface GoogleExecuteContext {
  readonly params: unknown;
  readonly accessToken: string;
  readonly fetchImpl: typeof fetch;
  readonly signal?: AbortSignal;
}

/** Accepts the RFC 3339 timestamps Google APIs use, with or without an offset. */
export const IsoDateTimeSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => !Number.isNaN(Date.parse(value)), "Expected an ISO 8601 date-time.");

export function limitItems<T>(items: readonly T[]): readonly T[] {
  return items.slice(0, CONTENT_MAX_ITEMS);
}

/**
 * Narrow a provider payload with its response schema. Anything unexpected
 * becomes a generic failure so provider text never reaches the agent turn.
 */
export function parseResponse<T>(schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ContentRequestError("failed", "The service returned an unexpected response.");
  }
  return parsed.data;
}

export function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64").toString("utf8");
}

async function readBoundedText(response: Response): Promise<string> {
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
}

/**
 * One bounded plain-text GET. Drive export answers with text rather than JSON,
 * so it cannot use fetchJson; redirects, timeouts and status mapping match it.
 */
export async function fetchText(
  fetchImpl: typeof fetch,
  url: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "error",
      headers: { authorization: `Bearer ${accessToken}`, accept: "text/plain" },
      signal: controller.signal,
    });
    if (!response.ok) throw statusError(response.status);
    return await readBoundedText(response);
  } catch (error) {
    if (error instanceof ContentRequestError) throw error;
    if (controller.signal.aborted) {
      throw new ContentRequestError("failed", "The service request timed out.");
    }
    throw new ContentRequestError("failed", "The service request failed.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
