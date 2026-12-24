import { afterEach, describe, expect, it, vi } from "vitest";
import { createHostedStudioBridge } from "./hosted-bridge";

const fixture = vi.hoisted(() => ({
  connect: vi.fn(),
  close: vi.fn(async () => {}),
  open: vi.fn(),
  cleanup: undefined as undefined | ((serverId: string) => Promise<void>),
}));

vi.mock("@/features/remote-routes/remote-access/client", () => ({
  registerRemotePreviewCleanup: vi.fn((callback: (serverId: string) => Promise<void>) => {
    fixture.cleanup = callback;
  }),
  resolveNativeRemotePreview: vi.fn(async () => ({ offer: {}, credential: "trusted" })),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => null }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }) },
}));
vi.mock("./hosted-transport", () => ({
  createHostedPreviewTransport: () => ({ open: fixture.open }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  fixture.open.mockReset();
  fixture.connect.mockReset();
  fixture.close.mockClear();
  fixture.cleanup = undefined;
});

describe("hosted Studio parent boundary", () => {
  it("binds only the registered frame and denies forged cross-origin service requests", async () => {
    fixture.open.mockResolvedValue({
      connect: fixture.connect,
      close: fixture.close,
      state: vi.fn(async () => ({ state: "ready" })),
      keepRunning: vi.fn(async () => ({ idleDeadlineAt: Date.now() + 1000 })),
    });
    let onMessage: ((event: MessageEvent) => void) | undefined;
    vi.stubGlobal("window", {
      addEventListener(type: string, callback: (event: MessageEvent) => void) {
        if (type === "message") onMessage = callback;
      },
    });
    const bridge = createHostedStudioBridge();
    const viewer = await bridge.open({
      serverId: "host",
      target: { workspaceId: "workspace", scriptName: "dev" },
      browserId: "pane",
    });
    expect(viewer.url).toMatch(
      /^https:\/\/[a-f0-9]{32}\.preview\.lyrestudio\.net\/__amble\/broker$/,
    );
    let brokerPort: MessagePort | undefined;
    const source = {
      postMessage: vi.fn((_data, _origin, ports: MessagePort[]) => {
        brokerPort = ports[0];
      }),
    };
    bridge.attachFrame?.({
      viewerId: viewer.viewerId,
      frame: { src: viewer.url, contentWindow: source } as unknown as HTMLIFrameElement,
    });
    onMessage?.({
      data: { type: "amble.preview.ready" },
      origin: "https://wrong.invalid",
      source,
    } as unknown as MessageEvent);
    expect(source.postMessage).not.toHaveBeenCalled();
    onMessage?.({
      data: { type: "amble.preview.ready" },
      origin: new URL(viewer.url).origin,
      source: {},
    } as MessageEvent);
    expect(source.postMessage).not.toHaveBeenCalled();
    onMessage?.({
      data: { type: "amble.preview.ready" },
      origin: new URL(viewer.url).origin,
      source,
    } as unknown as MessageEvent);
    expect(source.postMessage).toHaveBeenCalledOnce();

    const channel = new MessageChannel();
    const denied = new Promise<unknown>((resolve) => {
      channel.port2.addEventListener("message", ({ data }) => resolve(data));
    });
    brokerPort!.postMessage(
      {
        type: "amble.preview.request",
        method: "GET",
        url: "https://app.lyrestudio.net/private",
        credentials: "include",
        destination: "document",
        headers: [],
        body: null,
      },
      [channel.port1],
    );
    await expect(denied).resolves.toEqual({ type: "error" });
    expect(fixture.connect).not.toHaveBeenCalled();
    await bridge.close({ viewerId: viewer.viewerId });
    expect(fixture.close).toHaveBeenCalledOnce();
    brokerPort?.close();
    channel.port2.close();
  });

  it("closes an admitted late session after host cleanup instead of publishing a viewer", async () => {
    let finishOpen!: (session: unknown) => void;
    fixture.open.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishOpen = resolve;
        }),
    );
    vi.stubGlobal("window", { addEventListener: vi.fn() });
    const bridge = createHostedStudioBridge();
    const pending = bridge.open({
      serverId: "host",
      target: { workspaceId: "workspace", scriptName: "dev" },
      browserId: "pane",
    });
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
    const cleanup = fixture.cleanup?.("host");
    finishOpen({
      connect: fixture.connect,
      close: fixture.close,
      state: vi.fn(),
      keepRunning: vi.fn(),
    });
    await expect(pending).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    await cleanup;
    expect(fixture.close).toHaveBeenCalledOnce();
  });

  it("closes the previous viewer before opening a different project", async () => {
    let finishFirstClose!: () => void;
    const firstClose = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishFirstClose = resolve;
        }),
    );
    const secondClose = vi.fn(async () => {});
    fixture.open
      .mockResolvedValueOnce({ connect: fixture.connect, close: firstClose })
      .mockResolvedValueOnce({ connect: fixture.connect, close: secondClose });
    vi.stubGlobal("window", { addEventListener: vi.fn() });
    const bridge = createHostedStudioBridge();
    const first = await bridge.open({
      serverId: "host",
      target: { workspaceId: "first", scriptName: "dev" },
      browserId: "pane",
    });
    const next = bridge.open({
      serverId: "host",
      target: { workspaceId: "second", scriptName: "dev" },
      browserId: "pane",
    });
    await vi.waitFor(() => expect(firstClose).toHaveBeenCalledOnce());
    expect(fixture.open).toHaveBeenCalledTimes(1);
    finishFirstClose();
    const second = await next;
    expect(fixture.open).toHaveBeenCalledTimes(2);
    expect(first.viewerId).not.toBe(second.viewerId);
    await expect(bridge.state({ viewerId: first.viewerId })).rejects.toThrow(
      "PREVIEW_ACCESS_REVOKED",
    );
    await bridge.close({ viewerId: second.viewerId });
    expect(secondClose).toHaveBeenCalledOnce();
  });

  it("discards an older open that settles after a newer selection", async () => {
    let finishFirst!: (session: unknown) => void;
    const lateClose = vi.fn(async () => {});
    const activeClose = vi.fn(async () => {});
    fixture.open
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ connect: fixture.connect, close: activeClose });
    vi.stubGlobal("window", { addEventListener: vi.fn() });
    const bridge = createHostedStudioBridge();
    const earlier = bridge.open({
      serverId: "host",
      target: { workspaceId: "first", scriptName: "dev" },
      browserId: "pane",
    });
    await vi.waitFor(() => expect(fixture.open).toHaveBeenCalledOnce());
    const current = bridge.open({
      serverId: "host",
      target: { workspaceId: "second", scriptName: "dev" },
      browserId: "pane",
    });
    expect(fixture.open).toHaveBeenCalledOnce();
    finishFirst({ connect: fixture.connect, close: lateClose });
    await expect(earlier).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    expect(lateClose).toHaveBeenCalledOnce();
    const active = await current;
    await bridge.close({ viewerId: active.viewerId });
    expect(activeClose).toHaveBeenCalledOnce();
  });
});
