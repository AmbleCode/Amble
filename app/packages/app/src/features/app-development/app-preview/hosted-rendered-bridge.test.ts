import { afterEach, describe, expect, it, vi } from "vitest";
import { createHostedRenderedStudioBridge } from "./hosted-rendered-bridge";

const fixture = vi.hoisted(() => ({
  client: {
    isConnected: true,
    getLastServerInfoMessage: (): { features: Record<string, boolean> } => ({
      features: { previewRtcLan: true, previewRendered: true },
    }),
  },
  openRtc: vi.fn(),
  openWeb: vi.fn(),
  transportOpen: vi.fn(),
  resolve: vi.fn(async () => ({ offer: { serverId: "host" }, credential: "saved" })),
  ports: undefined as undefined | { openChannel(offer: unknown): Promise<unknown> },
}));

vi.mock("@/features/remote-routes/remote-access/client", () => ({
  registerRemotePreviewCleanup: vi.fn(),
  resolveNativeRemotePreview: fixture.resolve,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => fixture.client }),
}));
vi.mock("@/utils/native-encrypted-relay", () => ({ exchange: vi.fn() }));
vi.mock("@/utils/preview-channel.web", () => ({ openWebPreviewChannel: fixture.openWeb }));
vi.mock("./hosted-rtc-viewer", () => ({ openHostedRtcViewer: fixture.openRtc }));
vi.mock("./hosted-transport", () => ({
  createHostedPreviewTransport: (ports: unknown) => {
    fixture.ports = ports as typeof fixture.ports;
    return {
      open: (authority: unknown, target: unknown, signal: AbortSignal, options: unknown) =>
        fixture.transportOpen(ports, authority, target, signal, options),
    };
  },
}));

const target = { workspaceId: "workspace", scriptName: "dev" };

function session() {
  return {
    renderOpen: vi.fn(async () => ({ renderId: "render" })),
    renderVideo: vi.fn(async () => {}),
    renderClose: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
}

afterEach(() => {
  fixture.openRtc.mockReset();
  fixture.openWeb.mockReset();
  fixture.transportOpen.mockReset();
  fixture.resolve.mockClear();
  fixture.ports = undefined;
  fixture.client.isConnected = true;
  vi.useRealTimers();
});

describe("hosted browser preview LAN selection", () => {
  it("bounds local media retirement when the remote close acknowledgement never arrives", async () => {
    vi.useFakeTimers();
    let signal!: AbortSignal;
    const rtcViewer = {
      openChannel: vi.fn(async () => ({ close: vi.fn() })),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    const admitted = session();
    admitted.renderClose.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("PREVIEW_DISCONNECTED")), {
            once: true,
          });
        }),
    );
    fixture.transportOpen.mockImplementation(async (ports, authority, _target, abortSignal) => {
      signal = abortSignal;
      await ports.openChannel(authority.offer, signal);
      return admitted;
    });
    const bridge = createHostedRenderedStudioBridge();
    const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
    const closing = bridge.close({ viewerId: opened.viewerId });
    await vi.advanceTimersByTimeAsync(1000);
    expect(signal.aborted).toBe(true);
    expect(rtcViewer.close).toHaveBeenCalled();
    await closing;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("withdraws video and pending status when authenticated control disconnects", async () => {
    vi.useFakeTimers();
    let signal!: AbortSignal;
    const rtcViewer = {
      openChannel: vi.fn(async () => ({ close: vi.fn() })),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    const admitted = session();
    const pendingState = vi.fn(
      () =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("PREVIEW_DISCONNECTED")), {
            once: true,
          });
        }),
    );
    fixture.transportOpen.mockImplementation(async (ports, authority, _target, abortSignal) => {
      signal = abortSignal ?? new AbortController().signal;
      await ports.openChannel(authority.offer, signal);
      return { ...admitted, state: pendingState };
    });
    const bridge = createHostedRenderedStudioBridge();
    const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
    const pending = bridge.state({ viewerId: opened.viewerId });
    void pending.catch(() => undefined);
    fixture.client.isConnected = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(signal.aborted).toBe(true);
    await expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
    expect(rtcViewer.close).toHaveBeenCalledOnce();
    await expect(bridge.state({ viewerId: opened.viewerId })).rejects.toThrow(
      "PREVIEW_DISCONNECTED",
    );
    await bridge.close({ viewerId: opened.viewerId });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("reports a locally superseded open as superseded, not as a host revocation", async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    fixture.transportOpen
      .mockImplementationOnce(async () => {
        await firstGate;
        return session();
      })
      .mockImplementationOnce(async () => session());
    const bridge = createHostedRenderedStudioBridge();
    const first = bridge.open({ serverId: "host", target, browserId: "pane" });
    void first.catch(() => undefined);
    const second = bridge.open({ serverId: "host", target, browserId: "pane" });
    releaseFirst();
    await expect(first).rejects.toThrow("PREVIEW_SUPERSEDED");
    await expect(second).resolves.toMatchObject({ url: "about:blank" });
  });
  it("reports an older host before asking it for a rendered preview lease", async () => {
    const prior = fixture.client.getLastServerInfoMessage;
    fixture.client.getLastServerInfoMessage = () => ({
      features: { previewRtcLan: true, previewRendered: false },
    });
    try {
      const bridge = createHostedRenderedStudioBridge();
      await expect(bridge.open({ serverId: "host", target, browserId: "pane" })).rejects.toThrow(
        "PREVIEW_ACCESS_UNAVAILABLE",
      );
      expect(fixture.resolve).not.toHaveBeenCalled();
      expect(fixture.transportOpen).not.toHaveBeenCalled();
    } finally {
      fixture.client.getLastServerInfoMessage = prior;
    }
  });
  it("proves the authenticated RTC channel before opening a preview lease", async () => {
    const rtcChannel = { close: vi.fn() };
    const rtcViewer = { openChannel: vi.fn(async () => rtcChannel), close: vi.fn(async () => {}) };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    const admitted = session();
    fixture.transportOpen.mockImplementation(
      async (ports, authority, _target, _signal, options) => {
        expect(await ports.openChannel(authority.offer)).toBe(rtcChannel);
        expect(options).toEqual({ persistentFrames: false });
        return admitted;
      },
    );

    const bridge = createHostedRenderedStudioBridge();
    const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
    expect(opened.partition).toMatch(/^amble-rendered-[a-f0-9]{32}$/);
    expect(bridge.renderedFrameDelayMs?.(opened.viewerId)).toBe(50);
    expect(fixture.openRtc).toHaveBeenCalledOnce();
    expect(fixture.openWeb).not.toHaveBeenCalled();
    await bridge.close({ viewerId: opened.viewerId });
    expect(rtcViewer.close).toHaveBeenCalledOnce();
  });

  it("tries paid RTC after LAN failure before using the image relay", async () => {
    const prior = fixture.client.getLastServerInfoMessage;
    fixture.client.getLastServerInfoMessage = () => ({
      features: { previewRtcLan: true, previewRtcRelay: true, previewRendered: true },
    });
    const relayChannel = { close: vi.fn() };
    const relayViewer = {
      sessionId: "r".repeat(32),
      openChannel: vi.fn(async () => relayChannel),
      videoStream: vi.fn(() => null),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockRejectedValueOnce(new Error("PREVIEW_CONNECTION_TIMEOUT"));
    fixture.openRtc.mockResolvedValueOnce(relayViewer);
    fixture.transportOpen.mockImplementation(async (ports, authority) => {
      expect(await ports.openChannel(authority.offer)).toBe(relayChannel);
      return session();
    });
    try {
      const bridge = createHostedRenderedStudioBridge();
      const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
      expect(fixture.openRtc).toHaveBeenCalledTimes(2);
      expect(fixture.openRtc.mock.calls[0]?.[3]).toBeUndefined();
      expect(fixture.openRtc.mock.calls[1]?.[3]).toBe("relay");
      expect(fixture.openWeb).not.toHaveBeenCalled();
      await bridge.close({ viewerId: opened.viewerId });
    } finally {
      fixture.client.getLastServerInfoMessage = prior;
    }
  });

  it("exposes video only after the host acknowledges the exact render and RTC bind", async () => {
    const prior = fixture.client.getLastServerInfoMessage;
    fixture.client.getLastServerInfoMessage = () => ({
      features: { previewRtcLan: true, previewRendered: true, previewRenderedVideo: true },
    });
    const stream = {} as MediaStream;
    const rtcViewer = {
      sessionId: "s".repeat(32),
      openChannel: vi.fn(async () => ({ close: vi.fn() })),
      videoStream: vi.fn(() => stream),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    const admitted = session();
    fixture.transportOpen.mockImplementation(async (ports, authority) => {
      await ports.openChannel(authority.offer);
      return admitted;
    });
    try {
      const bridge = createHostedRenderedStudioBridge();
      const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
      expect(admitted.renderVideo).toHaveBeenCalledExactlyOnceWith("render", rtcViewer.sessionId);
      expect(bridge.renderedVideoStream?.(opened.viewerId)).toBe(stream);
      await bridge.close({ viewerId: opened.viewerId });

      admitted.renderVideo.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
      const fallback = await bridge.open({ serverId: "host", target, browserId: "pane" });
      expect(bridge.renderedVideoStream?.(fallback.viewerId)).toBeNull();
      await bridge.close({ viewerId: fallback.viewerId });
    } finally {
      fixture.client.getLastServerInfoMessage = prior;
    }
  });

  it("enables repeated frames only with the live host capability", async () => {
    const prior = fixture.client.getLastServerInfoMessage;
    fixture.client.getLastServerInfoMessage = () => ({
      features: {
        previewRtcLan: false,
        previewRendered: true,
        previewRenderedPersistentFrames: true,
      },
    });
    fixture.openWeb.mockResolvedValue({ close: vi.fn() });
    fixture.transportOpen.mockImplementation(
      async (_ports, _authority, _target, _signal, options) => {
        expect(options).toEqual({ persistentFrames: true });
        return session();
      },
    );
    try {
      const bridge = createHostedRenderedStudioBridge();
      const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
      expect(bridge.renderedFrameDelayMs?.(opened.viewerId)).toBe(33);
      await bridge.close({ viewerId: opened.viewerId });
    } finally {
      fixture.client.getLastServerInfoMessage = prior;
    }
  });

  it("keeps a linked page behind the host navigation capability", async () => {
    const bridge = createHostedRenderedStudioBridge();
    await expect(
      bridge.open({ serverId: "host", target, browserId: "pane", initialPath: "/docs#setup" }),
    ).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(fixture.resolve).not.toHaveBeenCalled();
    expect(fixture.transportOpen).not.toHaveBeenCalled();

    const prior = fixture.client.getLastServerInfoMessage;
    fixture.client.getLastServerInfoMessage = () => ({
      features: {
        previewRtcLan: true,
        previewRendered: true,
        previewRenderedNavigation: true,
      },
    });
    const admitted = session();
    fixture.transportOpen.mockResolvedValue(admitted);
    try {
      const opened = await bridge.open({
        serverId: "host",
        target,
        browserId: "pane",
        initialPath: "/docs?q=1#setup",
      });
      expect(admitted.renderOpen).toHaveBeenCalledWith(1280, 720, "/docs?q=1#setup");
      await bridge.close({ viewerId: opened.viewerId });
    } finally {
      fixture.client.getLastServerInfoMessage = prior;
    }
  });

  it("uses the web preview route when the LAN channel cannot open", async () => {
    const rtcViewer = {
      openChannel: vi.fn(async () => {
        throw new Error("PREVIEW_CONNECTION_TIMEOUT");
      }),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    const webChannel = { close: vi.fn() };
    fixture.openWeb.mockResolvedValue(webChannel);
    fixture.transportOpen.mockImplementation(async (ports, authority) => {
      expect(await ports.openChannel(authority.offer)).toBe(webChannel);
      return session();
    });

    const bridge = createHostedRenderedStudioBridge();
    const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
    expect(rtcViewer.close).toHaveBeenCalledOnce();
    expect(fixture.openWeb).toHaveBeenCalledOnce();
    await bridge.close({ viewerId: opened.viewerId });
  });

  it("keeps an admitted RTC lease on its original route after a later channel failure", async () => {
    const rtcViewer = {
      openChannel: vi
        .fn()
        .mockResolvedValueOnce({ close: vi.fn() })
        .mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED")),
      close: vi.fn(async () => {}),
    };
    fixture.openRtc.mockResolvedValue(rtcViewer);
    fixture.transportOpen.mockImplementation(async (ports, authority) => {
      await ports.openChannel(authority.offer);
      return session();
    });

    const bridge = createHostedRenderedStudioBridge();
    const opened = await bridge.open({ serverId: "host", target, browserId: "pane" });
    await expect(fixture.ports!.openChannel({ serverId: "host" })).rejects.toThrow(
      "PREVIEW_DISCONNECTED",
    );
    expect(fixture.openWeb).not.toHaveBeenCalled();
    await bridge.close({ viewerId: opened.viewerId });
  });
});
