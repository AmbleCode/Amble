import { request } from "node:http";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

type Verification = NonNullable<WorkspaceScriptPayload["verification"]>;
export interface PreviewServiceIdentity {
  hostname: string;
  port: number;
  terminalId: string;
}

// A daemon-wide ceiling also bounds simultaneous requests from different sessions.
const MAX_ACTIVE_PROBES = 4;
const PROBE_TIMEOUT_MS = 4000;
let activeProbes = 0;

/** Only the owning workspace service may resolve this identity; no client destinations. */
export async function verifyPreviewService(
  resolveCurrent: () => PreviewServiceIdentity | null,
  signal?: AbortSignal,
): Promise<Verification> {
  const identity = resolveCurrent();
  if (!identity) return { code: "PREVIEW_NOT_RUNNING" };
  if (signal?.aborted) return { code: "PREVIEW_CHECK_CANCELLED" };
  if (activeProbes >= MAX_ACTIVE_PROBES) return { code: "PREVIEW_CHECK_BUSY" };
  activeProbes++;
  try {
    const result = await new Promise<Verification>((resolve) => {
      let settled = false;
      const finish = (outcome: Verification) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        req.destroy();
        // The settled guard above makes completion idempotent across socket events.
        // eslint-disable-next-line promise/no-multiple-resolved
        resolve(outcome);
      };
      const req = request({
        hostname: "127.0.0.1",
        port: identity.port,
        path: "/",
        method: "GET",
        agent: false,
        headers: { Host: identity.hostname, Connection: "close" },
      });
      const abort = () => finish({ code: "PREVIEW_CHECK_CANCELLED" });
      const timer = setTimeout(() => finish({ code: "PREVIEW_CHECK_TIMEOUT" }), PROBE_TIMEOUT_MS);
      req.once("response", (response) => {
        const httpStatus = response.statusCode ?? 0;
        // Never read or return app content. Node's HTTP client does not follow redirects.
        response.destroy();
        finish({
          code: httpStatus >= 200 && httpStatus < 300 ? "PREVIEW_HTTP_OK" : "PREVIEW_HTTP_ERROR",
          ...(httpStatus ? { httpStatus } : {}),
        });
      });
      req.once("error", () => finish({ code: "PREVIEW_CHECK_FAILED" }));
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      else req.end();
    });
    const current = resolveCurrent();
    if (
      !current ||
      current.hostname !== identity.hostname ||
      current.port !== identity.port ||
      current.terminalId !== identity.terminalId
    )
      return { code: "PREVIEW_SERVICE_CHANGED" };
    return result;
  } finally {
    activeProbes--;
  }
}
