import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { DaemonClient, DaemonConnectionError } from "./daemon-client.js";
import { cloudControlOrigin, createCloudWorkspacesTransport } from "./cloud-workspaces.js";

const list = {
  computers: [],
  usage: {
    periodStart: "2026-10-01T00:00:00Z",
    periodEnd: "2026-11-01T00:00:00Z",
    computeSeconds: 0,
    storageBytes: 0,
    estimatedCostCents: null,
    reservedCents: 0,
    budgetCents: null,
    asOf: "2026-10-22T00:00:00Z",
  },
};

interface CheckpointInternals {
  transport: object | null;
  connectionState: { status: string };
  lastServerInfoMessage: { features: Record<string, unknown> };
  resolveWaiters(message: SessionOutboundMessage): void;
  clearWaiters(error: Error): void;
}
const checkpointClients: CheckpointInternals[] = [];
afterEach(() => {
  for (const client of checkpointClients.splice(0)) {
    client.clearWaiters(new DaemonConnectionError("Fixture closed"));
    client.transport = null;
  }
});
function checkpointClient(features: Record<string, unknown>) {
  const send = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "cloud-safe-return-fixture",
    webSocketFactory: vi.fn(),
  });
  const internal = client as unknown as CheckpointInternals;
  Object.assign(internal, {
    transport: { send },
    connectionState: { status: "connected" },
    lastServerInfoMessage: { features },
  });
  checkpointClients.push(internal);
  const respond = (
    result: unknown,
    target = { workspaceId: "workspace", cloudComputerId: "cloud" },
  ) => {
    const requestId = JSON.parse(send.mock.calls.at(-1)![0]).message.requestId;
    internal.resolveWaiters({
      type: "cloud.checkpoint.response",
      payload: { requestId, ...target, result },
    } as SessionOutboundMessage);
  };
  return { client, send, respond };
}

describe("cloud project sync daemon transport", () => {
  const target = { workspaceId: "workspace", cloudComputerId: "cloud" };
  it.each([undefined, false])("sends no sync action when cloudProjectSync is %s", async (flag) => {
    const f = checkpointClient({
      cloudCheckpoints: true,
      cloudCheckpointSafeReturn: true,
      ...(flag === undefined ? {} : { cloudProjectSync: flag }),
    });
    await expect(f.client.cloudCheckpoint({ ...target, action: "sync.status" })).rejects.toThrow(
      "CLOUD_CHECKPOINT_UNAVAILABLE",
    );
    await expect(
      f.client.cloudCheckpoint({
        ...target,
        action: "sync.control",
        input: { operation: "enable" },
      }),
    ).rejects.toThrow("CLOUD_CHECKPOINT_UNAVAILABLE");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("parses a host sync report when advertised", async () => {
    const f = checkpointClient({ cloudCheckpoints: true, cloudProjectSync: true });
    const pending = f.client.cloudCheckpoint({ ...target, action: "sync.status" });
    f.respond({
      action: "sync.status",
      data: {
        state: "off",
        code: null,
        consent: null,
        lastVerifiedSync: null,
        syncedFiles: 0,
        syncedBytes: 0,
        notSynced: {
          total: 0,
          excluded: 0,
          secret: 0,
          oversized: 0,
          blocked: 0,
          overLimit: 0,
          other: 0,
          entries: [],
        },
        returnRevision: null,
        conflicts: [],
      },
    });
    await expect(pending).resolves.toMatchObject({ action: "sync.status", data: { state: "off" } });
  });
});

describe("cloud safe-return daemon transport", () => {
  const target = { workspaceId: "workspace", cloudComputerId: "cloud" };
  const revisions = { departureRevision: "a".repeat(64), returnRevision: "b".repeat(64) };
  it.each([undefined, false, "true"])(
    "sends no new action when safe-return support is %s",
    async (flag) => {
      const f = checkpointClient({
        cloudCheckpoints: true,
        ...(flag === undefined ? {} : { cloudCheckpointSafeReturn: flag }),
      });
      await expect(f.client.cloudCheckpoint({ ...target, action: "latest" })).rejects.toThrow(
        "CLOUD_CHECKPOINT_UNAVAILABLE",
      );
      await expect(
        f.client.cloudCheckpoint({ ...target, action: "return.sync", input: revisions }),
      ).rejects.toThrow("CLOUD_CHECKPOINT_UNAVAILABLE");
      expect(f.send).not.toHaveBeenCalled();
    },
  );
  it("keeps legacy status usable without the new capability and parses null latest", async () => {
    const legacy = checkpointClient({ cloudCheckpoints: true });
    const pending = legacy.client.cloudCheckpoint({ ...target, action: "status" });
    legacy.respond({
      action: "status",
      data: {
        continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
        lastSuccessfulSync: null,
      },
    });
    await expect(pending).resolves.toMatchObject({ action: "status" });
    const f = checkpointClient({ cloudCheckpoints: true, cloudCheckpointSafeReturn: true });
    const latest = f.client.cloudCheckpoint({ ...target, action: "latest" });
    f.respond({ action: "latest", data: null });
    await expect(latest).resolves.toEqual({ action: "latest", data: null });
  });
  it("pins safe-return revisions and rejects a substituted response", async () => {
    const f = checkpointClient({ cloudCheckpoints: true, cloudCheckpointSafeReturn: true });
    const result = { status: "partial", applied: ["app.ts"], conflicts: ["other.ts"], failed: [] };
    const pending = f.client.cloudCheckpoint({
      ...target,
      action: "return.sync",
      input: revisions,
    });
    f.respond({ action: "return.sync", data: { ...revisions, result } });
    await expect(pending).resolves.toMatchObject({ data: { ...revisions, result } });
    const rejected = f.client.cloudCheckpoint({
      ...target,
      action: "return.sync",
      input: revisions,
    });
    f.respond({
      action: "return.sync",
      data: { ...revisions, returnRevision: "c".repeat(64), result },
    });
    await expect(rejected).rejects.toThrow("CLOUD_CHECKPOINT_DENIED");
  });
});

describe("cloud account transport", () => {
  it("probes grants through the fixed authenticated GET and validates the reply", async () => {
    const fetcher = vi.fn(async () => Response.json({ grants: [] }));
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: fetcher,
    });
    expect(await exchange({ action: "checkpoint-grants" }, { accessToken: "secret" })).toEqual({
      grants: [],
    });
    expect(fetcher).toHaveBeenCalledWith(
      new URL("https://cloud.example/v1/cloud-workspaces/checkpoint-grants"),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer secret" }),
      }),
    );
  });

  it.each([404, 403, 503])("a failed grant probe stays a read failure (%s)", async (status) => {
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: async () =>
        Response.json(
          {
            error: {
              code: "CLOUD_WORKSPACE_UNAVAILABLE",
              message: "Unavailable",
              retryable: false,
            },
          },
          { status },
        ),
    });
    await expect(
      exchange({ action: "checkpoint-grants" }, { accessToken: "secret" }),
    ).rejects.toThrow();
  });

  it("rejects a grant reply containing a credential", async () => {
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: async () => Response.json({ grants: [], token: "private" }),
    });
    await expect(
      exchange({ action: "checkpoint-grants" }, { accessToken: "secret" }),
    ).rejects.toMatchObject({ code: "CLOUD_CONTROL_RESPONSE_INVALID" });
  });

  it("rejects non-HTTPS, credentialed or path-based control origins before sending", () => {
    for (const value of [
      "http://cloud.example",
      "https://user:pass@cloud.example",
      "https://cloud.example/elsewhere",
      "https://cloud.example/?token=secret",
    ])
      expect(() => cloudControlOrigin(value)).toThrow();
  });
  it("uses the fixed route, bearer-only credentials and no redirect/cookie transport", async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: async (url, init) => {
        sent = { url: String(url), init: init! };
        return Response.json(list);
      },
    });
    expect(await exchange({ action: "list" }, { accessToken: "account-secret" })).toEqual(list);
    expect(sent).toMatchObject({
      url: "https://cloud.example/v1/cloud-workspaces",
      init: {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        headers: {
          Authorization: "Bearer account-secret",
          "X-Amble-Cloud-Features": "checkpoint-import",
          // Previous release (v0.1.11) hosts read the old spelling.
          "X-Lyre-Cloud-Features": "checkpoint-import",
        },
      },
    });
  });
  it("lets a write run past the read timeout but still gives up on a stalled read", async () => {
    vi.useFakeTimers();
    try {
      const outcome = (
        request: Parameters<ReturnType<typeof createCloudWorkspacesTransport>>[0],
      ) => {
        let aborted = false;
        const exchange = createCloudWorkspacesTransport({
          endpoint: "https://cloud.example",
          fetch: (_url, init) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => {
                aborted = true;
                reject(new Error("aborted"));
              });
            }),
        });
        const settled = exchange(request, { accessToken: "secret" }).catch(() => undefined);
        return { settled, wasAborted: () => aborted };
      };
      const read = outcome({ action: "list" });
      const write = outcome({
        action: "stop",
        id: "computer",
        requestId: "request",
        input: { expectedRevision: 1 },
      } as never);
      const start = outcome({
        action: "start",
        id: "computer",
        requestId: "request-start",
        input: { expectedRevision: 1 },
      } as never);
      await vi.advanceTimersByTimeAsync(31_000);
      expect(read.wasAborted()).toBe(true);
      expect(write.wasAborted()).toBe(false);
      await vi.advanceTimersByTimeAsync(100_000);
      expect(write.wasAborted()).toBe(true);
      // A start waits for the machine to report ready, which the service allows 5 minutes for.
      expect(start.wasAborted()).toBe(false);
      await vi.advanceTimersByTimeAsync(180_000);
      expect(start.wasAborted()).toBe(false);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(start.wasAborted()).toBe(true);
      await Promise.all([read.settled, write.settled, start.settled]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("denies malformed and oversized replies without exposing raw private text", async () => {
    for (const body of ['{"private":"account-secret"}', " ".repeat(2 * 1024 * 1024 + 1)]) {
      const exchange = createCloudWorkspacesTransport({
        endpoint: "https://cloud.example",
        fetch: async () => new Response(body),
      });
      await expect(exchange({ action: "list" }, { accessToken: "secret" })).rejects.toMatchObject({
        code: "CLOUD_CONTROL_RESPONSE_INVALID",
      });
    }
  });
  it("sends automaticSync only when asked and parses legacy and grant binding replies", async () => {
    const bodies: unknown[] = [];
    const replies = [
      { bindingToken: "t".repeat(43), expiresAt: "2026-11-07T12:10:00Z" },
      {
        bindingToken: "lsg_" + "t".repeat(40),
        expiresAt: "2026-12-07T12:00:00Z",
        automaticSync: {
          grantId: "grant-1",
          expiresAt: "2026-12-07T12:00:00Z",
          renewAfter: "2026-11-30T12:00:00Z",
        },
      },
    ];
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init!.body)));
        return Response.json(replies[bodies.length - 1]);
      },
    });
    const input = { sourceHostId: "host", localWorkspaceId: "ws", localProjectId: "project" };
    const base = { action: "checkpoint-binding" as const, id: "cloud", requestId: "r-1" };
    expect(await exchange({ ...base, input }, { accessToken: "secret" })).toEqual(replies[0]);
    expect(
      await exchange(
        { ...base, requestId: "r-2", input: { ...input, automaticSync: true } },
        { accessToken: "secret" },
      ),
    ).toEqual(replies[1]);
    // A request without the field is byte-for-byte the legacy body.
    expect(bodies).toEqual([input, { ...input, automaticSync: true }]);
  });
  it("fences a reply after account revocation", async () => {
    const controller = new AbortController();
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://cloud.example",
      fetch: async () => {
        controller.abort();
        return Response.json(list);
      },
    });
    await expect(
      exchange({ action: "list" }, { accessToken: "secret", signal: controller.signal }),
    ).rejects.toMatchObject({ code: "ACCOUNT_AUTH_REQUIRED" });
  });
});

describe("cloud usage meter read", () => {
  const meter = {
    periodStart: "2026-11-07T00:00:00Z",
    periodEnd: "2026-12-08T00:00:00Z",
    runningSeconds: 45_000,
    includesConservativeIntervals: false,
    retainedDisks: 1,
    retainedStorageGiB: 10,
    allowance: { runningSecondsPerMonth: 360_000, storageGiB: 10, maxDisks: 1 },
    // A newer control service may report more; the client drops it instead of refusing.
    somethingNew: true,
  };
  const exchangeReplying = (status: number, body: unknown) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    const exchange = createCloudWorkspacesTransport({
      endpoint: "https://control.example",
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    return { fetch, exchange };
  };

  it("reads the account meter with one GET and keeps only known fields", async () => {
    const { fetch, exchange } = exchangeReplying(200, meter);
    const result = await exchange({ action: "meter" }, { accessToken: "token" });
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe("https://control.example/v1/cloud-workspaces/meter");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(result).toEqual({
      ...meter,
      somethingNew: undefined,
      allowance: { runningSecondsPerMonth: 360_000, storageGiB: 10 },
    });
  });

  it("refuses a malformed meter rather than reading it as zero", async () => {
    const { exchange } = exchangeReplying(200, { ...meter, runningSeconds: null });
    await expect(exchange({ action: "meter" }, { accessToken: "token" })).rejects.toMatchObject({
      code: "CLOUD_CONTROL_RESPONSE_INVALID",
    });
  });
});
