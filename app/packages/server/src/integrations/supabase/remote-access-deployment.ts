import type { RemoteTimeDeployment } from "../../features/remote-routes/remote-access-time/index.js";

const PAID_TIERS = ["premium", "ai", "business"] as const;

function positiveSeconds(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/**
 * Version 1 is the earlier Free pool (paid unmetered). Version 2 (Free local-only) is
 * deliberately not activated. Version 3 meters every paid plan against its own monthly hours
 * and gives Free none; the figures are the account service's, never a host constant.
 */
function classifyPolicy(response: Response, value: unknown): RemoteTimeDeployment {
  if (!response.ok || !value || typeof value !== "object" || Array.isArray(value)) return "legacy";
  const result = value as Record<string, unknown>;
  if (result.version === 1) return result.freeMonthlySeconds === 1800 ? "ready" : "legacy";
  if (result.version !== 3 || result.freeMonthlySeconds !== 0) return "legacy";
  if (
    result.freePreviewMonthlySeconds !== undefined &&
    !positiveSeconds(result.freePreviewMonthlySeconds)
  )
    return "legacy";
  const plans = result.monthlySeconds as Record<string, unknown> | null | undefined;
  if (!plans || typeof plans !== "object" || Array.isArray(plans)) return "legacy";
  return PAID_TIERS.every((tier) => positiveSeconds(plans[tier])) ? "ready" : "legacy";
}

/** Before activation, only an explicit policy denial closes existing Free access. */
export async function probeRemoteAccessTimeDeployment(dependencies: {
  account: { projectUrl: string; publishableKey: string } | undefined;
  fetch?: typeof fetch;
}): Promise<RemoteTimeDeployment> {
  const account = dependencies.account;
  // Unconfigured installations retain local/account-free legacy workflows.
  if (!account) return "legacy";
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(account.projectUrl)) return "legacy";
  const url = `${account.projectUrl}/rest/v1/rpc/lyre_remote_access_policy`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  timer.unref();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await (dependencies.fetch ?? fetch)(url, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { apikey: account.publishableKey, "Content-Type": "application/json" },
      body: "{}",
    });
    // Authorization takes precedence over content parsing, body errors or timeout.
    if (response.status === 401 || response.status === 403) return "unavailable";
    if (
      response.status !== 200 ||
      response.redirected ||
      (response.url && response.url !== url) ||
      !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    )
      return "legacy";
    reader = response.body?.getReader();
    if (!reader) return "legacy";
    let length = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (controller.signal.aborted) return "legacy";
      if (done) break;
      length += value.byteLength;
      if (length > 8192) return "legacy";
      chunks.push(value);
    }
    return classifyPolicy(response, JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    return "legacy";
  } finally {
    clearTimeout(timer);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}
