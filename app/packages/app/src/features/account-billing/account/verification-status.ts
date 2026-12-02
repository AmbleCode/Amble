import { subscribeAccountSession } from "./session-events";

/** Read only the authenticated database flag. This never issues or completes a challenge. */
export function createVerificationStatusReader(deps: {
  config(): { url: string; key: string } | null;
  identity(): { userId: string; generation: number } | null;
  token(): Promise<string | null>;
  current(userId: string, generation: number): boolean;
  fetcher?: typeof fetch;
}) {
  return async (): Promise<boolean> => {
    const config = deps.config();
    if (!config) throw new Error("ACCOUNT_VERIFICATION_SETUP_REQUIRED");
    const identity = deps.identity();
    if (!identity) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const token = await deps.token();
    const current = () => deps.current(identity.userId, identity.generation);
    if (!token || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const abort = () => {
      controller.abort();
      void reader?.cancel().catch(() => {});
    };
    const retire = () => {
      if (!current()) abort();
    };
    const unsubscribe = subscribeAccountSession(retire);
    const timer = setTimeout(abort, 15_000);
    try {
      const url = `${config.url}/rest/v1/rpc/lyre_voice_verification_status`;
      const response = await (deps.fetcher ?? fetch)(url, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      const required = await readRequired(response, url, controller.signal, (next) => {
        reader = next;
      });
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      return required;
    } catch (cause) {
      // eslint-disable-next-line preserve-caught-error -- Only bounded diagnostics leave the account owner.
      throw new Error(
        !current() || (cause instanceof Error && cause.message === "ACCOUNT_AUTH_REQUIRED")
          ? "ACCOUNT_AUTH_REQUIRED"
          : "ACCOUNT_VERIFICATION_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      unsubscribe();
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  };
}

async function readRequired(
  response: Response,
  url: string,
  signal: AbortSignal,
  captureReader: (reader: ReadableStreamDefaultReader<Uint8Array>) => void,
): Promise<boolean> {
  if (response.status === 401 || response.status === 403) throw new Error("ACCOUNT_AUTH_REQUIRED");
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== url) ||
    !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
  )
    throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
  captureReader(reader);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (signal.aborted) throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
    if (done) break;
    size += value.byteLength;
    if (size > 8192) throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (
    !value ||
    typeof value !== "object" ||
    !("required" in value) ||
    typeof value.required !== "boolean"
  )
    throw new Error("ACCOUNT_VERIFICATION_UNAVAILABLE");
  return value.required;
}
