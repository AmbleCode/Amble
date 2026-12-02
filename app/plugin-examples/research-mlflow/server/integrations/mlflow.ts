import { z } from "zod";
import { metric, type Run } from "../../shared/contracts";

export class MlflowError extends Error {}
export function fail(code: string, message: string): never {
  throw new MlflowError(`MLFLOW_${code}: ${message}`);
}

export function normalizeOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail("ORIGIN", "Enter an HTTP(S) server origin.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    return fail(
      "ORIGIN",
      "Use an HTTPS origin, or HTTP on loopback, without a path or credentials.",
    );
  }
  return url.origin;
}

const boundedText = z.string().max(6000);
const wireMetric = metric.extend({
  step: z.coerce.number().int().safe().default(0),
  timestamp: z.coerce.number().int().min(0).max(8_640_000_000_000_000),
});
const wireRun = z.object({
  info: z.object({
    run_id: z.string().min(1).max(256),
    experiment_id: z.string().min(1).max(256),
    run_name: z.string().max(1024).optional(),
    status: z.string().max(64),
  }),
  data: z
    .object({
      params: z
        .array(z.object({ key: z.string().max(250), value: boundedText }))
        .max(200)
        .default([]),
      metrics: z.array(wireMetric).max(200).default([]),
    })
    .default({ params: [], metrics: [] }),
});
const next = z.string().max(4096).optional();
function toRun(value: z.infer<typeof wireRun>, experimentId: string): Run {
  if (value.info.experiment_id !== experimentId)
    return fail("RUN_SCOPE", "The server returned a run from a different experiment.");
  return {
    id: value.info.run_id,
    experimentId,
    name: value.info.run_name ?? value.info.run_id,
    status: value.info.status,
    params: value.data.params,
    metrics: value.data.metrics.map((m) => ({
      key: m.key,
      value: m.value,
      step: m.step,
      timestamp: m.timestamp,
    })),
  };
}

async function readResponse(response: Response, maxBytes: number): Promise<unknown> {
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 300 && response.status < 400)
      return fail("REDIRECT", "Tracking server redirects are blocked. Configure its final origin.");
    if (response.status === 401 || response.status === 403)
      return fail("AUTH", "The tracking server denied access. Check its credentials.");
    return fail("HTTP", `Tracking server returned HTTP ${response.status}.`);
  }
  if (!response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    await response.body?.cancel();
    return fail("RESPONSE", "The tracking server did not return JSON.");
  }
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return fail("LIMIT", "Tracking response exceeds 2 MiB. Narrow the data on the server.");
  }
  const reader = response.body?.getReader();
  if (!reader) return fail("RESPONSE", "The tracking server returned no response body.");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return fail("LIMIT", "Tracking response exceeds the response limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
}

/** Fixed paths only. Each response is bounded while streaming, including decompressed data. */
export class MlflowApi {
  constructor(
    private readonly timeoutMs = 10_000,
    private readonly maxBytes = 2 * 1024 * 1024,
  ) {}
  private async request<T>(
    config: { origin: string; token?: string },
    path: string,
    method: "GET" | "POST",
    values: Record<string, unknown>,
    schema: z.ZodType<T>,
    signal: AbortSignal,
  ): Promise<T> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) controller.abort();
    const timer = setTimeout(abort, this.timeoutMs);
    try {
      const url = new URL(`/api/2.0/mlflow/${path}`, normalizeOrigin(config.origin));
      if (method === "GET")
        for (const [key, value] of Object.entries(values))
          if (value !== undefined) url.searchParams.set(key, String(value));
      const response = await fetch(url, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
          ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
        },
        ...(method === "POST" ? { body: JSON.stringify(values) } : {}),
      });
      const result = schema.safeParse(await readResponse(response, this.maxBytes));
      if (!result.success)
        return fail(
          "RESPONSE",
          "Tracking response has unsupported fields or exceeds the data limits.",
        );
      return result.data;
    } catch (error) {
      if (error instanceof MlflowError) throw error;
      if (controller.signal.aborted)
        return fail(
          "CANCELLED",
          "Tracking request expired or its connection was closed. Refresh to retry.",
        );
      return fail(
        "NETWORK",
        "Cannot read the tracking server. Check its availability and response format.",
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  async experiments(
    config: { origin: string; token?: string },
    pageToken: string | undefined,
    signal: AbortSignal,
  ) {
    const result = await this.request(
      config,
      "experiments/search",
      "POST",
      { max_results: 50, page_token: pageToken, view_type: "ACTIVE_ONLY", order_by: ["name ASC"] },
      z.object({
        experiments: z
          .array(
            z.object({
              experiment_id: z.string().min(1).max(256),
              name: z.string().max(1024),
              lifecycle_stage: z.string().max(64).default("active"),
            }),
          )
          .max(50)
          .default([]),
        next_page_token: next,
      }),
      signal,
    );
    return {
      experiments: result.experiments.map((e) => ({
        id: e.experiment_id,
        name: e.name,
        lifecycle: e.lifecycle_stage,
      })),
      nextPageToken: result.next_page_token || undefined,
    };
  }
  async runs(
    config: { origin: string; token?: string },
    experimentId: string,
    pageToken: string | undefined,
    signal: AbortSignal,
  ) {
    const result = await this.request(
      config,
      "runs/search",
      "POST",
      {
        experiment_ids: [experimentId],
        max_results: 25,
        page_token: pageToken,
        run_view_type: "ACTIVE_ONLY",
      },
      z.object({ runs: z.array(wireRun).max(25).default([]), next_page_token: next }),
      signal,
    );
    return {
      runs: result.runs.map((r) => toRun(r, experimentId)),
      nextPageToken: result.next_page_token || undefined,
    };
  }
  async run(
    config: { origin: string; token?: string },
    experimentId: string,
    runId: string,
    signal: AbortSignal,
  ) {
    const result = await this.request(
      config,
      "runs/get",
      "GET",
      { run_id: runId },
      z.object({ run: wireRun }),
      signal,
    );
    if (result.run.info.run_id !== runId)
      return fail("RUN_SCOPE", "The server returned a different run.");
    return toRun(result.run, experimentId);
  }
  async history(
    config: { origin: string; token?: string },
    experimentId: string,
    runId: string,
    metricKey: string,
    pageToken: string | undefined,
    signal: AbortSignal,
    validate: () => Promise<void> = async () => {},
  ) {
    const run = await this.run(config, experimentId, runId, signal);
    if (!run.metrics.some((m) => m.key === metricKey))
      return fail("METRIC_SCOPE", "Choose a metric from this run.");
    await validate();
    const result = await this.request(
      config,
      "metrics/get-history",
      "GET",
      { run_id: runId, metric_key: metricKey, max_results: 100, page_token: pageToken },
      z.object({ metrics: z.array(wireMetric).max(100).default([]), next_page_token: next }),
      signal,
    );
    if (result.metrics.some((m) => m.key !== metricKey))
      return fail("METRIC_SCOPE", "The server returned a different metric.");
    return {
      metrics: result.metrics.map((m) => ({
        key: m.key,
        value: m.value,
        step: m.step,
        timestamp: m.timestamp,
      })),
      nextPageToken: result.next_page_token || undefined,
    };
  }
}
