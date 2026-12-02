import { fetch as nativeFetch } from "expo/fetch";
import {
  SAFETY_REPORT_RECIPIENT_HEADER,
  SAFETY_REPORT_RECIPIENT_HEADER_VALUE,
  SafetyReportRequestSchema,
  SafetyReportResultSchema,
  type SafetyReportRequest,
  type SafetyReportPolicy,
} from "@getpaseo/protocol/safety-reporting";
import {
  accountServiceConfiguration,
  getAccountAccessToken,
  getAccountSessionGeneration,
} from "@/features/account-billing/account";
import { isSafetyReportingEnabled, REPORT_POLICY_TTL_MS } from "./config";
const codes = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "SAFETY_REPORT_SETUP_REQUIRED",
  "SAFETY_REPORT_INVALID",
  "SAFETY_REPORT_RATE_LIMITED",
  "SAFETY_REPORT_REVIEW_REQUIRED",
  "SAFETY_REPORT_UNAVAILABLE",
]);
function safeFailure(error: unknown): never {
  if (error instanceof Error && codes.has(error.message)) throw error;
  throw new Error("SAFETY_REPORT_UNAVAILABLE");
}
async function readBody(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
): Promise<unknown> {
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const abort = () => {
    rejectAbort(new Error("SAFETY_REPORT_UNAVAILABLE"));
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  try {
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      size += value.byteLength;
      if (size > 8192) throw new Error("SAFETY_REPORT_UNAVAILABLE");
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
    signal.removeEventListener("abort", abort);
  }
}
export function createSafetyReportTransport() {
  const lifetime = new AbortController();
  let review: { generation: number; policy: SafetyReportPolicy; at: number } | null = null;
  const requireEnabled = () => {
    if (!isSafetyReportingEnabled()) {
      review = null;
      throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
    }
  };
  const requireCurrent = (generation: number) => {
    if (lifetime.signal.aborted || generation !== getAccountSessionGeneration())
      throw new Error("ACCOUNT_AUTH_REQUIRED");
  };
  const requireReviewed = (generation: number, version: string) => {
    if (
      review?.generation !== generation ||
      review.policy.version !== version ||
      Date.now() < review.at ||
      Date.now() - review.at >= REPORT_POLICY_TTL_MS
    )
      throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
  };
  return {
    close: () => lifetime.abort(),
    async request(raw: SafetyReportRequest) {
      requireEnabled();
      const parsed = SafetyReportRequestSchema.safeParse(raw);
      if (!parsed.success) throw new Error("SAFETY_REPORT_INVALID");
      const input = parsed.data;
      const config = accountServiceConfiguration();
      if (!config) throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
      const generation = getAccountSessionGeneration();
      const token = await getAccountAccessToken();
      requireEnabled();
      if (!token) throw new Error("ACCOUNT_AUTH_REQUIRED");
      requireCurrent(generation);
      if (input.action === "submit") requireReviewed(generation, input.policyVersion);
      const reviewed = review;
      review = null;
      const at = Date.now();
      if (input.action === "submit") {
        review = reviewed;
        const fresh = await send({ action: "policy" }, config, token, lifetime.signal);
        requireEnabled();
        requireCurrent(generation);
        if (
          fresh.phase !== "policy" ||
          JSON.stringify(fresh.policy) !== JSON.stringify(reviewed?.policy) ||
          Date.now() - at >= REPORT_POLICY_TTL_MS
        )
          throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
        review = { generation, policy: fresh.policy, at };
      }
      const result = await send(input, config, token, lifetime.signal);
      requireEnabled();
      requireCurrent(generation);
      if (result.phase === "policy" && Date.now() - at >= REPORT_POLICY_TTL_MS)
        throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
      if (result.phase === "policy") review = { generation, policy: result.policy, at };
      return result;
    },
  };
}
async function send(
  input: SafetyReportRequest,
  config: { url: string; key: string },
  token: string,
  lifetime: AbortSignal,
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  lifetime.addEventListener("abort", abort, { once: true });
  if (lifetime.aborted) abort();
  const timer = setTimeout(abort, 15000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const body = JSON.stringify(input);
    if (new TextEncoder().encode(body).byteLength > 16384) throw new Error("SAFETY_REPORT_INVALID");
    const response = await nativeFetch(`${config.url}/functions/v1/amble-safety-reports`, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        [SAFETY_REPORT_RECIPIENT_HEADER]: SAFETY_REPORT_RECIPIENT_HEADER_VALUE,
      },
      body,
    });
    reader = response.body?.getReader();
    if (!reader) throw new Error("SAFETY_REPORT_UNAVAILABLE");
    const value = await readBody(reader, controller.signal);
    if (!response.ok) {
      const code = (value as { code?: unknown })?.code;
      throw new Error(
        typeof code === "string" && codes.has(code) ? code : "SAFETY_REPORT_UNAVAILABLE",
      );
    }
    const parsed = SafetyReportResultSchema.safeParse(value);
    if (
      !parsed.success ||
      (input.action === "policy"
        ? parsed.data.phase !== "policy"
        : parsed.data.phase !== "received")
    )
      throw new Error("SAFETY_REPORT_UNAVAILABLE");
    return parsed.data;
  } catch (error) {
    safeFailure(error);
  } finally {
    clearTimeout(timer);
    lifetime.removeEventListener("abort", abort);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}
