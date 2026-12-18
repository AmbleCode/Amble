import { z } from "zod";

/** Read-only content reads stay small enough to sit in one agent turn. */
export const CONTENT_MAX_ITEMS = 25;
export const CONTENT_MAX_TEXT = 16384;
const MAX_RESPONSE_BYTES = 1048576;
const REQUEST_TIMEOUT_MS = 15000;

export type ConnectionsReadErrorCode =
  | "unsupported_operation"
  | "invalid_input"
  | "not_connected"
  | "needs_reauth"
  | "denied"
  | "not_found"
  | "rate_limited"
  | "failed";

export type ConnectionsReadOutcome =
  | {
      status: "ok";
      providerId: string;
      operation: string;
      title?: string;
      text: string;
      truncated: boolean;
    }
  | { status: "error"; code: ConnectionsReadErrorCode; message: string };

export interface ContentRequest {
  providerId: string;
  operation: string;
  params: unknown;
  accessToken: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}

export interface OAuthContentAdapter {
  readonly providerIds: readonly string[];
  /** Strict per-operation input schemas; the adapter validates them itself. */
  readonly operations: Readonly<Record<string, z.ZodTypeAny>>;
  /** The operations one provider id actually serves; `operations` is the whole family's. */
  operationsFor(providerId: string): Readonly<Record<string, z.ZodTypeAny>>;
  read(request: ContentRequest): Promise<ConnectionsReadOutcome>;
}

/** Adapter-local failure with a stable code; never carries a provider body. */
export class ContentRequestError extends Error {
  constructor(
    readonly code: ConnectionsReadErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ContentRequestError";
  }
}

export function errorOutcome(error: unknown): ConnectionsReadOutcome {
  if (error instanceof ContentRequestError) {
    return { status: "error", code: error.code, message: error.message };
  }
  return { status: "error", code: "failed", message: "The service request failed." };
}

export function clampText(text: string): { text: string; truncated: boolean } {
  if (text.length <= CONTENT_MAX_TEXT) return { text, truncated: false };
  return { text: text.slice(0, CONTENT_MAX_TEXT), truncated: true };
}

export function textOutcome(input: {
  providerId: string;
  operation: string;
  text: string;
  title?: string;
}): ConnectionsReadOutcome {
  const clamped = clampText(input.text);
  return {
    status: "ok",
    providerId: input.providerId,
    operation: input.operation,
    ...(input.title ? { title: input.title.slice(0, 256) } : {}),
    text: clamped.text,
    truncated: clamped.truncated,
  };
}

export function statusError(status: number): ContentRequestError {
  if (status === 401)
    return new ContentRequestError("needs_reauth", "Sign in again on this computer.");
  if (status === 403)
    return new ContentRequestError("denied", "This account cannot read that item.");
  if (status === 404) return new ContentRequestError("not_found", "The item was not found.");
  if (status === 429)
    return new ContentRequestError("rate_limited", "The service is rate limiting requests.");
  return new ContentRequestError("failed", "The service request failed.");
}

async function boundedBody(response: Response): Promise<string> {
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
 * One bounded GET. Redirects are refused so a provider cannot move the bearer
 * token to another host, and the caller's abort signal still wins.
 */
export async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "error",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!response.ok) throw statusError(response.status);
    const body = await boundedBody(response);
    try {
      return JSON.parse(body) as unknown;
    } catch {
      throw new ContentRequestError("failed", "The service returned an unexpected response.");
    }
  } catch (error) {
    if (error instanceof ContentRequestError) throw error;
    if (controller.signal.aborted)
      throw new ContentRequestError("failed", "The service request timed out.");
    throw new ContentRequestError("failed", "The service request failed.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

const HTML_ENTITY_TEXT: Readonly<Record<string, string>> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
};

/** Plain text from provider HTML, bounded and without scripts or styles. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(
      /&(nbsp|amp|lt|gt|quot|#39);/gi,
      (entity, name: string) => HTML_ENTITY_TEXT[name.toLowerCase()] ?? entity,
    )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
