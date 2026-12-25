import { afterEach, expect, it, vi } from "vitest";
import { createStudioPreviewCapabilityBridge, type StudioRenderedLease } from "./index";
import {
  createStudioPreviewClient,
  previewEnvelope,
  PREVIEW_REQUEST_TIMEOUT_MS,
  type StudioPreviewMessage,
} from "../../../app/src/features/app-development/vscode-studio/capabilities/preview";
import { createStudioHostedRenderedSessionFactory } from "../../../app/src/features/app-development/vscode-studio/capabilities/services";
import type { HostedPreviewSession } from "../../../app/src/features/app-development/app-preview/contracts/index";

const identity = { sessionId: "panel_1", channelId: "channel_1", generation: 1 };
const base = previewEnvelope(identity);
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const off of cleanup.splice(0)) off();
  vi.useRealTimers();
});
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function fixture() {
  let selected: string | null = "host";
  let trusted = true;
  let connected = true;
  const hostEnded = new AbortController();
  const lease: StudioRenderedLease = {
    signal: hostEnded.signal,
    frameDelayMs: 33,
    frame: vi.fn(async () => new Uint8Array([255, 216, 255, 217])),
    input: vi.fn(async () => {}),
    state: vi.fn(async () => ({ state: "ready", idleDeadlineAt: 123 })),
    keepRunning: vi.fn(async () => ({ idleDeadlineAt: 456 })),
    close: vi.fn(async () => {}),
  };
  const openSession = vi.fn(
    async (
      _input: Parameters<
        Parameters<typeof createStudioPreviewCapabilityBridge>[0]["openSession"]
      >[0],
    ) => lease,
  );
  const posted: StudioPreviewMessage[] = [];
  const incoming: StudioPreviewMessage[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const bridge = createStudioPreviewCapabilityBridge({
    identity,
    selectedServerId: () => selected,
    isTrusted: () => trusted,
    isConnected: () => connected,
    openSession,
    postMessage: (m) => {
      posted.push(m);
      for (const listener of listeners) listener(m);
    },
  });
  const client = createStudioPreviewClient({
    identity,
    selectedServerId: () => selected,
    isConnected: () => connected,
    postMessage: (m) => {
      incoming.push(m);
      bridge.receive(m);
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  });
  cleanup.push(() => {
    client.dispose();
    bridge.dispose();
  });
  const open = () =>
    client.open({
      serverId: "host",
      target: { workspaceId: "workspace", scriptName: "dev" },
      browserId: "browser",
      initialPath: "/start",
    });
  return {
    bridge,
    client,
    lease,
    posted,
    incoming,
    openSession,
    hostEnded,
    listeners,
    open,
    select: (id: string | null) => {
      selected = id;
    },
    untrust: () => {
      trusted = false;
    },
    disconnect: () => {
      connected = false;
    },
  };
}

it("composes a real scoped rendered lease and round-trips pixels, input, idle and close", async () => {
  const f = fixture();
  expect(f.openSession).not.toHaveBeenCalled();
  const opened = await f.open();
  expect(opened.url).toBe("about:blank");
  expect(opened.partition).toBe(`amble-rendered-${opened.viewerId}`);
  expect(opened.partition).toMatch(/^amble-rendered-[a-f0-9]{32}$/u);
  expect(f.openSession).toHaveBeenCalledWith(
    expect.objectContaining({
      serverId: "host",
      target: { workspaceId: "workspace", scriptName: "dev" },
      initialPath: "/start",
      signal: expect.any(AbortSignal),
    }),
  );
  expect(f.client.renderedFrameDelayMs?.(opened.viewerId)).toBe(33);
  expect(await f.client.renderedFrame!({ viewerId: opened.viewerId })).toEqual(
    new Uint8Array([255, 216, 255, 217]),
  );
  const event = { kind: "pointer", action: "down", x: 1, y: 2 } as const;
  await f.client.renderedInput!({ viewerId: opened.viewerId, event });
  expect(f.lease.input).toHaveBeenCalledWith(event);
  expect(await f.client.state({ viewerId: opened.viewerId })).toEqual({
    state: "ready",
    idleDeadlineAt: 123,
  });
  expect(await f.client.keepRunning!({ viewerId: opened.viewerId })).toEqual({
    idleDeadlineAt: 456,
  });
  await f.client.close({ viewerId: opened.viewerId });
  expect(f.lease.close).toHaveBeenCalledOnce();
  expect(JSON.stringify(f.posted)).not.toContain("credential");
  expect(JSON.stringify(f.posted)).not.toContain("renderId");
});
it.each(["sessionId", "channelId", "generation"])(
  "ignores foreign %s without dispatch",
  (field) => {
    const f = fixture();
    expect(
      f.bridge.receive({
        ...base,
        [field]: "wrong",
        kind: "request",
        requestId: "request_1",
        operation: "open",
        serverId: "host",
        target: { workspaceId: "workspace", scriptName: "dev" },
      }),
    ).toBe(false);
    expect(f.openSession).not.toHaveBeenCalled();
  },
);
it.each([
  { url: "http://unapproved" },
  { credential: "injected" },
  { target: { workspaceId: "workspace", scriptName: "dev", port: 1234 } },
  { initialPath: "//other-host" },
])("denies arbitrary URLs/auth/target widening: %o", (extra) => {
  const f = fixture();
  f.bridge.receive({
    ...base,
    kind: "request",
    requestId: "request_1",
    operation: "open",
    serverId: "host",
    target: { workspaceId: "workspace", scriptName: "dev" },
    ...extra,
  });
  expect(f.openSession).not.toHaveBeenCalled();
  expect(f.posted.at(-1)).toMatchObject({ kind: "failure", code: "PREVIEW_ACCESS_DENIED" });
});
it("denies wrong selected host, untrusted workspaces and malformed input before owner calls", async () => {
  const f = fixture();
  await expect(
    f.client.open({
      serverId: "other",
      target: { workspaceId: "w", scriptName: "d" },
      browserId: "b",
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.openSession).not.toHaveBeenCalled();
  const opened = await f.open();
  f.bridge.receive({
    ...base,
    kind: "request",
    requestId: "request_2",
    operation: "input",
    viewerId: opened.viewerId,
    event: { kind: "pointer", action: "down", x: -1, y: 2 },
  });
  expect(f.lease.input).not.toHaveBeenCalled();
  f.untrust();
  await expect(
    f.client.renderedInput!({ viewerId: opened.viewerId, event: { kind: "text", text: "x" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.lease.input).not.toHaveBeenCalled();
});
it("unknown viewer cannot access another session; request replay cannot dispatch twice", async () => {
  const f = fixture();
  const opened = await f.open();
  const request = {
    ...base,
    kind: "request",
    requestId: "request_2",
    operation: "frame",
    viewerId: "foreign_viewer",
  };
  f.bridge.receive(request);
  await flush();
  expect(f.lease.frame).not.toHaveBeenCalled();
  expect(f.posted.at(-1)).toMatchObject({ code: "PREVIEW_ACCESS_REVOKED" });
  expect(f.bridge.receive({ ...request, viewerId: opened.viewerId })).toBe(false);
});
it("cancels late opens on disposal and never exposes a late result to a new host", async () => {
  const f = fixture();
  let resolve!: (lease: StudioRenderedLease) => void;
  f.openSession.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.open();
  const rejected = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  f.client.dispose();
  resolve(f.lease);
  await rejected;
  await flush();
  expect(f.lease.close).toHaveBeenCalledOnce();
  expect(f.posted.some((m) => m.kind === "result" && m.operation === "open")).toBe(false);
  expect(f.listeners.size).toBe(0);
});
it("host revocation immediately denies input and rejects an in-flight frame", async () => {
  const f = fixture();
  const opened = await f.open();
  let resolve!: (b: Uint8Array) => void;
  vi.mocked(f.lease.frame).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.client.renderedFrame!({ viewerId: opened.viewerId });
  const rejected = expect(pending).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
  f.hostEnded.abort();
  await rejected;
  resolve(new Uint8Array([1]));
  await flush();
  await expect(
    f.client.renderedInput!({ viewerId: opened.viewerId, event: { kind: "text", text: "x" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
  expect(f.lease.input).not.toHaveBeenCalled();
  expect(f.lease.close).toHaveBeenCalledOnce();
});
it("control withdrawal retires the lease on the retained one-second cadence", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await f.open();
  f.disconnect();
  vi.advanceTimersByTime(1000);
  await flush();
  expect(f.lease.close).toHaveBeenCalledOnce();
  f.bridge.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("single-flight frame limits do not dispatch duplicate work", async () => {
  const f = fixture();
  const opened = await f.open();
  let resolve!: (b: Uint8Array) => void;
  vi.mocked(f.lease.frame).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const one = f.client.renderedFrame!({ viewerId: opened.viewerId });
  await expect(f.client.renderedFrame!({ viewerId: opened.viewerId })).rejects.toThrow(
    "PREVIEW_BUFFER_LIMIT",
  );
  resolve(new Uint8Array([1]));
  expect(await one).toEqual(new Uint8Array([1]));
  expect(f.lease.frame).toHaveBeenCalledOnce();
});
it("fast input remains ordered while an earlier host input is still pending", async () => {
  const f = fixture();
  const opened = await f.open();
  let release!: () => void;
  vi.mocked(f.lease.input).mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const firstEvent = { kind: "key", action: "down", key: "a", code: "KeyA" } as const;
  const secondEvent = { kind: "key", action: "up", key: "a", code: "KeyA" } as const;
  const first = f.client.renderedInput!({ viewerId: opened.viewerId, event: firstEvent });
  const second = f.client.renderedInput!({ viewerId: opened.viewerId, event: secondEvent });
  await flush();
  expect(f.lease.input).toHaveBeenCalledTimes(1);
  release();
  await Promise.all([first, second]);
  expect(f.lease.input).toHaveBeenNthCalledWith(1, firstEvent);
  expect(f.lease.input).toHaveBeenNthCalledWith(2, secondEvent);
});
it("does not serialize private fields or arbitrary provider/socket errors", async () => {
  const f = fixture();
  const opened = await f.open();
  const privateState = {
    state: "ready",
    idleDeadlineAt: 12,
    credential: "fixture-secret",
  };
  vi.mocked(f.lease.state).mockResolvedValueOnce(privateState);
  await f.client.state({ viewerId: opened.viewerId });
  expect(JSON.stringify(f.posted)).not.toContain("fixture-secret");
  vi.mocked(f.lease.frame).mockRejectedValueOnce(new Error("fixture-secret URL C:/private"));
  await expect(f.client.renderedFrame!({ viewerId: opened.viewerId })).rejects.toThrow(
    "PREVIEW_DISCONNECTED",
  );
  expect(JSON.stringify(f.posted)).not.toContain("fixture-secret");
});
it("request timeout sends cancellation and disposal releases timers", async () => {
  vi.useFakeTimers();
  const posted: StudioPreviewMessage[] = [];
  const client = createStudioPreviewClient({
    identity,
    selectedServerId: () => "host",
    isConnected: () => true,
    subscribe: () => () => {},
    postMessage: (m) => {
      posted.push(m);
    },
  });
  cleanup.push(() => client.dispose());
  const pending = client.open({
    serverId: "host",
    target: { workspaceId: "w", scriptName: "dev" },
    browserId: "b",
  });
  const rejected = expect(pending).rejects.toThrow("PREVIEW_CONNECTION_TIMEOUT");
  vi.advanceTimersByTime(PREVIEW_REQUEST_TIMEOUT_MS);
  await rejected;
  expect(posted.at(-1)).toMatchObject({ operation: "cancel", cancelledRequestId: "request_1" });
  client.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("close remains available after trust withdrawal and does not dispatch new input", async () => {
  const f = fixture();
  const opened = await f.open();
  f.untrust();
  await f.client.close({ viewerId: opened.viewerId });
  expect(f.lease.close).toHaveBeenCalledOnce();
});
it("host project denial is preserved and does not fabricate a viewer", async () => {
  const f = fixture();
  f.openSession.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
  await expect(f.open()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.posted.some((m) => m.kind === "result" && m.operation === "open")).toBe(false);
  expect(f.lease.frame).not.toHaveBeenCalled();
});
it("disposal clears extension deadlines even if the injected opener has not settled", async () => {
  vi.useFakeTimers();
  const f = fixture();
  let resolve!: (lease: StudioRenderedLease) => void;
  f.openSession.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.open();
  const rejected = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  f.client.dispose();
  f.bridge.dispose();
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
  resolve(f.lease);
  await flush();
  expect(f.lease.close).toHaveBeenCalledOnce();
});
it("reuses existing HostedPreviewSession methods and owns close on abort", async () => {
  const session: HostedPreviewSession = {
    expiresAt: Date.now() + 10000,
    authentication: vi.fn(
      async () => ({ type: "amble.preview.auth.status", state: "unavailable" }) as const,
    ),
    connect: vi.fn(async () => {
      throw new Error("FIXTURE_CONNECT_UNAVAILABLE");
    }),
    renderOpen: vi.fn(async () => ({
      type: "amble.preview.render.opened" as const,
      renderId: "private_render_id",
      width: 1280,
      height: 720,
    })),
    renderFrame: vi.fn(async () => new Uint8Array([1])),
    renderVideo: vi.fn(async () => {}),
    renderInput: vi.fn(async () => {}),
    renderClose: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    state: vi.fn(async () => ({
      state: "ready",
      idleDeadlineAt: undefined,
      idleStopFailed: false,
    })),
    keepRunning: vi.fn(async () => ({ idleDeadlineAt: 1 })),
  };
  const factory = createStudioHostedRenderedSessionFactory({
    openOwnerSession: vi.fn(async () => session),
    persistentFrames: () => true,
  });
  const controller = new AbortController();
  const lease = await factory({
    serverId: "host",
    target: { workspaceId: "w", scriptName: "dev" },
    signal: controller.signal,
    initialPath: "/start",
  });
  expect(session.renderOpen).toHaveBeenCalledWith(1280, 720, "/start");
  await lease.frame();
  expect(session.renderFrame).toHaveBeenCalledWith("private_render_id");
  controller.abort();
  await lease.close();
  expect(session.renderClose).toHaveBeenCalledWith("private_render_id");
  expect(session.close).toHaveBeenCalledOnce();
  await expect(lease.frame()).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
});
