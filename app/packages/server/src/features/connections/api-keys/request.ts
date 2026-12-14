// One HTTPS call to the origin the owner bound to a key. Follows the source's `http-action.ts`.

const MAX_REPLY = 64 * 1024;
const MAX_BODY = 4 * 1024;
const TIMEOUT_MS = 25_000;
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;

export type ApiMethod = (typeof METHODS)[number];
export const API_METHODS = METHODS;

export interface ApiCall {
  method: ApiMethod;
  url: string;
  /** Serialized JSON, exactly as it is shown to the owner and sent. */
  body?: string;
}

/** The URL is always on `origin`; the agent only chooses the path and query. */
export function buildApiCall(
  origin: string,
  input: { method: ApiMethod; path: string; body?: unknown },
): ApiCall | { error: string } {
  if (!input.path.startsWith("/") || input.path.startsWith("//") || input.path.includes("\\")) {
    return { error: "The path must start with a single / and stay on the key's origin." };
  }
  const url = new URL(input.path, origin);
  if (url.origin !== origin || url.href.length > 2048) {
    return { error: "The path must stay on the key's origin." };
  }
  url.hash = "";
  if (input.body === undefined) return { method: input.method, url: url.href };
  if (input.method === "GET" || input.method === "HEAD") {
    return { error: `${input.method} requests cannot have a body.` };
  }
  const body = JSON.stringify(input.body);
  if (Buffer.byteLength(body) > MAX_BODY) {
    return { error: "The body is too large to show the owner (4 KB limit)." };
  }
  return { method: input.method, url: url.href, body };
}

/** Removes the key and the usual ways an API might echo it back. */
export function redact(text: string, secret: string): string {
  const bytes = Buffer.from(secret, "utf8");
  const forms = [
    secret,
    encodeURIComponent(secret),
    JSON.stringify(secret).slice(1, -1),
    bytes.toString("base64"),
    bytes.toString("base64").replace(/=+$/, ""),
    bytes.toString("base64url"),
    bytes.toString("hex"),
  ];
  return forms
    .sort((a, b) => b.length - a.length)
    .reduce((out, form) => out.split(form).join("[key removed]"), text);
}

async function readCapped(response: Response, limit: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).toString("utf8");
}

export async function sendApiCall(input: {
  call: ApiCall;
  auth: { type: "bearer" } | { type: "header"; header: string };
  secret: string;
  readable: boolean;
  fetch: typeof fetch;
}): Promise<{ status: number; reply?: string; truncated?: boolean }> {
  const { call, auth, secret } = input;
  const headers: Record<string, string> =
    auth.type === "bearer" ? { Authorization: `Bearer ${secret}` } : { [auth.header]: secret };
  if (call.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await input.fetch(call.url, {
    method: call.method,
    headers,
    ...(call.body === undefined ? {} : { body: call.body }),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!input.readable) {
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status };
  }
  // Read past the cap by the longest echo, so a key cut in half at the cap is still removed.
  const raw = await readCapped(response, MAX_REPLY + secret.length * 3);
  const reply = redact(raw, secret);
  return {
    status: response.status,
    reply: reply.slice(0, MAX_REPLY),
    ...(reply.length > MAX_REPLY ? { truncated: true } : {}),
  };
}
