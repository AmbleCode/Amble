import { AccountUsageSchema, type AccountUsage } from "@getpaseo/protocol/account-usage";
import { accountUsageFetch } from "./network";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";

async function readUsageResponse(response: Response): Promise<unknown> {
  if ([401, 403].includes(response.status)) throw new Error("ACCOUNT_AUTH_REQUIRED");
  if (!response.ok) throw new Error("ACCOUNT_REQUEST_FAILED");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("ACCOUNT_REQUEST_FAILED");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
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
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } finally {
    void reader.cancel().catch(() => {});
  }
}

async function fetchAccountUsage(
  userId: string,
  generation: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const config = accountServiceConfiguration();
  const token = await getAccountAccessToken();
  if (!config || !token || !isAccountSessionCurrent(userId, generation))
    throw new Error("ACCOUNT_AUTH_REQUIRED");
  const controller = new AbortController();
  const retire = () => controller.abort();
  signal?.addEventListener("abort", retire, { once: true });
  if (signal?.aborted) retire();
  const timer = setTimeout(retire, 15_000);
  try {
    const response = await accountUsageFetch(`${config.url}/functions/v1/amble-account-usage`, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
      headers: { apikey: config.key, Authorization: `Bearer ${token}` },
    });
    const result = await readUsageResponse(response);
    if (controller.signal.aborted) throw new Error("ACCOUNT_REQUEST_FAILED");
    return result;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", retire);
    controller.abort();
  }
}

export async function readAccountUsage(
  userId: string,
  signal?: AbortSignal,
): Promise<AccountUsage> {
  const generation = getAccountSessionGeneration();
  const bridge = getAccountBridge();
  let result: unknown;
  try {
    if (bridge?.usage) {
      result = await bridge.usage();
    } else {
      result = await fetchAccountUsage(userId, generation, signal);
    }
    if (signal?.aborted || !isAccountSessionCurrent(userId, generation))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    const report = AccountUsageSchema.parse(result);
    if (report.userId !== userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return report;
  } catch (error) {
    // No service text, token or schema input enters UI diagnostics.
    // eslint-disable-next-line preserve-caught-error -- Private provider causes must never enter UI diagnostics.
    throw new Error(
      error instanceof Error && /\bACCOUNT_AUTH_REQUIRED\b/.test(error.message)
        ? "ACCOUNT_AUTH_REQUIRED"
        : "ACCOUNT_REQUEST_FAILED",
    );
  }
}
