import { CLOUD_BUILD_CODES, CloudBuildError } from "../../features/cloud/cloud-builds/index.js";
import type { AmbleCloudBuildTransportOptions } from "./transport.js";

export const CLOUD_BUILD_NOT_FOUND = Symbol("not-found");
type Method = "GET" | "POST" | "PUT" | "DELETE";
interface RequestOptions extends Pick<
  AmbleCloudBuildTransportOptions,
  "accountId" | "getAccessToken" | "assertAccountAuthorized"
> {
  origin: string;
  fetcher: typeof fetch;
  timeoutMs: number;
  responseLimit: number;
}
function failure(
  code: (typeof CLOUD_BUILD_CODES)[keyof typeof CLOUD_BUILD_CODES],
): CloudBuildError {
  return new CloudBuildError(code);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deadline(timeoutMs: number, external?: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  external?.addEventListener("abort", cancel, { once: true });
  if (external?.aborted) cancel();
  const timer = setTimeout(cancel, timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer);
      external?.removeEventListener("abort", cancel);
      cancel();
    },
  };
}

async function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw failure(CLOUD_BUILD_CODES.CANCELED);
  let cancel: (() => void) | undefined;
  const canceled = new Promise<never>((_, reject) => {
    cancel = () => reject(failure(CLOUD_BUILD_CODES.CANCELED));
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    return await Promise.race([operation, canceled]);
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
  }
}

function cancelBody(response: Response): void {
  try {
    void response.body?.cancel().catch(() => undefined);
  } catch {
    // Invalid or already closed responses cannot disclose their transport cause.
  }
}

async function boundedJson(
  response: Response,
  limit: number,
  signal: AbortSignal,
): Promise<unknown> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  const length = response.headers.get("content-length");
  if (
    contentType !== "application/json" ||
    !response.body ||
    (length !== null && (!/^(0|[1-9][0-9]*)$/u.test(length) || Number(length) > limit))
  ) {
    cancelBody(response);
    throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } finally {
    // Cancellation must not turn an unresponsive provider into an unbounded wait.
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function credentialFor(options: RequestOptions, signal: AbortSignal): Promise<string> {
  if (signal.aborted) throw failure(CLOUD_BUILD_CODES.CANCELED);
  const credential = await abortable(options.getAccessToken(options.accountId), signal);
  if (
    !isRecord(credential) ||
    credential.accountId !== options.accountId ||
    typeof credential.accessToken !== "string" ||
    !/^[A-Za-z0-9._~-]{1,8192}$/u.test(credential.accessToken)
  ) {
    throw failure(CLOUD_BUILD_CODES.SCOPE_DENIED);
  }
  return credential.accessToken;
}

function requestInit(
  method: Method,
  input: unknown,
  signal: AbortSignal,
  token: string,
  binarySha256?: string,
): RequestInit {
  const binary = input instanceof Uint8Array;
  return {
    method,
    redirect: "error",
    credentials: "omit",
    signal,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...(input === undefined
        ? {}
        : { "content-type": binary ? "application/octet-stream" : "application/json" }),
      ...(binarySha256 === undefined ? {} : { "x-content-sha256": binarySha256 }),
    },
    ...(input === undefined ? {} : { body: binary ? Buffer.from(input) : JSON.stringify(input) }),
  };
}

function validateStatus(
  response: Response,
  url: string,
  method: Method,
  expected: number,
): boolean {
  if (
    response.redirected ||
    (response.status >= 300 && response.status < 400) ||
    (response.url !== "" && response.url !== url)
  )
    throw failure(CLOUD_BUILD_CODES.TRANSPORT_DENIED);
  if (response.status === 401 || response.status === 403)
    throw failure(CLOUD_BUILD_CODES.SCOPE_DENIED);
  if (response.status === 413) throw failure(CLOUD_BUILD_CODES.CAPACITY);
  if (method === "GET" && response.status === 404) return false;
  if (response.status !== expected) throw failure(CLOUD_BUILD_CODES.UNAVAILABLE);
  return true;
}

function requestFailure(error: unknown, uncertain: boolean, signal?: AbortSignal): CloudBuildError {
  const known = error instanceof CloudBuildError;
  const definitive =
    known &&
    (error.code === CLOUD_BUILD_CODES.SCOPE_DENIED || error.code === CLOUD_BUILD_CODES.CAPACITY);
  if (uncertain && !definitive) return failure(CLOUD_BUILD_CODES.RESULT_UNKNOWN);
  if (known) {
    if (error.code === CLOUD_BUILD_CODES.CANCELED && !signal?.aborted)
      return failure(CLOUD_BUILD_CODES.UNAVAILABLE);
    return error;
  }
  return failure(CLOUD_BUILD_CODES.UNAVAILABLE);
}

export function createCloudBuildRequester(options: RequestOptions) {
  return async function request(
    path: string,
    method: Method,
    expectedStatus: number,
    input?: unknown,
    signal?: AbortSignal,
    activation = false,
    binarySha256?: string,
  ): Promise<unknown> {
    const pending = deadline(options.timeoutMs, signal);
    const url = `${options.origin}/v1/cloud-builds/${path}`;
    let sent = false;
    let response: Response | undefined;
    try {
      const token = await credentialFor(options, pending.signal);
      const authorized = options.assertAccountAuthorized(options.accountId);
      if (authorized !== undefined) await abortable(Promise.resolve(authorized), pending.signal);
      if (pending.signal.aborted) throw failure(CLOUD_BUILD_CODES.CANCELED);
      sent = true;
      const received: Response = await abortable(
        options
          .fetcher(url, requestInit(method, input, pending.signal, token, binarySha256))
          .then((result) => {
            if (pending.signal.aborted) cancelBody(result);
            return result;
          }),
        pending.signal,
      );
      response = received;
      if (!validateStatus(received, url, method, expectedStatus)) return CLOUD_BUILD_NOT_FOUND;
      return expectedStatus === 204
        ? null
        : await boundedJson(received, options.responseLimit, pending.signal);
    } catch (error) {
      throw requestFailure(error, activation && sent, signal);
    } finally {
      if (response) cancelBody(response);
      pending.dispose();
    }
  };
}
