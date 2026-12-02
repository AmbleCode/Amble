import { createSupabaseAuthClient } from "./auth-client.js";

/** Read-only authenticated status; renderers never supply an account, token or URL. */
export function createAccountVerificationTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  createSupabaseAuthClient(config);
  return async (identity: { accessToken: string; signal: AbortSignal }): Promise<boolean> => {
    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const retire = () => {
      controller.abort();
      void reader?.cancel().catch(() => {});
    };
    identity.signal.addEventListener("abort", retire, { once: true });
    if (identity.signal.aborted) retire();
    const timer = setTimeout(retire, 15_000);
    try {
      if (controller.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const url = `${config.projectUrl}/rest/v1/rpc/lyre_voice_verification_status`;
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${identity.accessToken}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      const required = await readRequired(response, url, controller.signal, (next) => {
        reader = next;
      });
      return required;
    } catch (cause) {
      // eslint-disable-next-line preserve-caught-error -- Only bounded public diagnostics cross account IPC.
      throw new Error(
        identity.signal.aborted ||
          (cause instanceof Error && cause.message === "ACCOUNT_AUTH_REQUIRED")
          ? "ACCOUNT_AUTH_REQUIRED"
          : "ACCOUNT_VERIFICATION_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      identity.signal.removeEventListener("abort", retire);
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
