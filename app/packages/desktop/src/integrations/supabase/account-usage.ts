import { AccountUsageSchema, type AccountUsage } from "@getpaseo/protocol/account-usage";
import { createSupabaseAuthClient } from "./auth-client.js";

export function createAccountUsageTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  createSupabaseAuthClient(config);
  return async (identity: {
    userId: string;
    accessToken: string;
    signal: AbortSignal;
  }): Promise<AccountUsage> => {
    const controller = new AbortController();
    const retire = () => controller.abort();
    identity.signal.addEventListener("abort", retire, { once: true });
    if (identity.signal.aborted) retire();
    const timer = setTimeout(retire, 15_000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const response = await fetcher(`${config.projectUrl}/functions/v1/amble-account-usage`, {
        method: "GET",
        redirect: "error",
        signal: controller.signal,
        headers: { apikey: config.publishableKey, Authorization: `Bearer ${identity.accessToken}` },
      });
      if (response.status === 401 || response.status === 403)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (!response.ok) throw new Error("ACCOUNT_REQUEST_FAILED");
      reader = response.body?.getReader();
      if (!reader) throw new Error("ACCOUNT_REQUEST_FAILED");
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 16_384) throw new Error("ACCOUNT_REQUEST_FAILED");
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const report = AccountUsageSchema.parse(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
      );
      if (controller.signal.aborted || report.userId !== identity.userId)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      return report;
    } catch (error) {
      // eslint-disable-next-line preserve-caught-error -- Only bounded public codes may cross the account IPC boundary.
      throw new Error(
        error instanceof Error && error.message === "ACCOUNT_AUTH_REQUIRED"
          ? "ACCOUNT_AUTH_REQUIRED"
          : "ACCOUNT_REQUEST_FAILED",
      );
    } finally {
      clearTimeout(timer);
      identity.signal.removeEventListener("abort", retire);
      controller.abort();
      void reader?.cancel().catch(() => {});
    }
  };
}
