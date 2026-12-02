/**
 * Main-only PostgREST RPC transport for the account control plane (ADR 0190).
 *
 * These calls are authenticated by the same account bearer the Edge route uses.
 * The database derives the caller from the validated JWT; no caller-selected
 * user, session or role is sent. PostgREST reports a missing function as
 * 404/PGRST202, which the caller caches so an older service is not probed on
 * every renewal. Any other refusal is an answer, never a reason to fall back.
 */
const BODY_LIMIT = 32768;

export class MissingControlPlaneRpc extends Error {}
export class ControlPlaneRpcError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = "ControlPlaneRpcError";
  }
}

const unavailable = () => new ControlPlaneRpcError(503, "");

function rejectedResponse(
  response: Response,
  url: string,
  limit: number,
  signal: AbortSignal,
): boolean {
  const declared = response.headers.get("content-length");
  return (
    signal.aborted ||
    response.redirected ||
    (response.url && response.url !== url) ||
    !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
    (declared !== null && (!/^(0|[1-9][0-9]{0,9})$/.test(declared) || Number(declared) > limit))
  );
}

async function readBoundedJson(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limit: number,
  signal: AbortSignal,
): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (signal.aborted) throw unavailable();
    if (done) break;
    size += value.byteLength;
    if (size > limit) throw unavailable();
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function rpcRefusal(status: number, value: unknown): ControlPlaneRpcError {
  const record = (value ?? {}) as { message?: unknown; code?: unknown };
  const code = typeof record.code === "string" ? record.code : null;
  let message = "";
  if (typeof record.message === "string") message = record.message;
  else if (code !== null) message = code;
  return new ControlPlaneRpcError(status, message, code);
}

export async function controlPlaneRpc(
  config: { projectUrl: string; publishableKey: string },
  name: string,
  body: unknown,
  token: string,
  lifetime: AbortSignal,
  fetcher: typeof fetch,
  limit = BODY_LIMIT,
): Promise<unknown> {
  if (!/^[a-z_]{3,64}$/.test(name)) return Promise.reject(unavailable());
  const url = `${config.projectUrl}/rest/v1/rpc/${name}`;
  const controller = new AbortController();
  const abort = () => controller.abort();
  lifetime.addEventListener("abort", abort, { once: true });
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let rejectAbort!: (error: Error) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => {
    void reader?.cancel().catch(() => {});
    rejectAbort(unavailable());
  };
  controller.signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(abort, 15_000);
  const operation = async () => {
    try {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      // Reject on metadata alone. A declared length over the cap must not read the
      // body, but the body is still cancelled so the connection is released.
      if (rejectedResponse(response, url, limit, controller.signal)) {
        void response.body?.cancel().catch(() => {});
        throw unavailable();
      }
      reader = response.body?.getReader();
      if (!reader) throw unavailable();
      const value = await readBoundedJson(reader, limit, controller.signal);
      if (response.status === 404 && (value as { code?: unknown } | null)?.code === "PGRST202")
        throw new MissingControlPlaneRpc();
      if (!response.ok) throw rpcRefusal(response.status, value);
      return value;
    } finally {
      void reader?.cancel().catch(() => {});
    }
  };
  try {
    if (lifetime.aborted) throw unavailable();
    return await Promise.race([operation(), stopped]);
  } catch (error) {
    if (error instanceof MissingControlPlaneRpc) throw error;
    if (error instanceof ControlPlaneRpcError) throw error;
    throw unavailable();
  } finally {
    clearTimeout(timer);
    lifetime.removeEventListener("abort", abort);
    controller.signal.removeEventListener("abort", onAbort);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}

/** Map a database denial object to one of the existing public error codes. */
export function controlPlaneDenial(value: unknown, codes: Record<string, string>): string | null {
  const denied = (value as { denied?: unknown } | null)?.denied;
  if (denied === undefined) return null;
  return typeof denied === "string" && Object.hasOwn(codes, denied) ? codes[denied]! : "";
}
