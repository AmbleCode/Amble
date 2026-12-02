import { expect, test, vi } from "vitest";
import { openNativeRtcVideo, type NativeRtcVideoControl } from "./native-video-viewer";
import { attachNativeVideo } from "./native-video-binding.web";
import type { PreviewRtcSignal } from "@getpaseo/protocol/preview-rtc";
import type { NativeSimulatorChannel } from "./simulator-channel";

function controlFixture(transport?: "relay") {
  const host = new RTCPeerConnection({ iceServers: [] });
  const signals = new Set<(signal: PreviewRtcSignal) => void>();
  const ended = new Set<() => void>();
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 90;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#008000";
  context.fillRect(0, 0, 160, 90);
  const source = canvas.captureStream(10);
  host.addTransceiver(source.getVideoTracks()[0]!, { direction: "sendonly" });
  const pump = setInterval(() => context.fillRect(0, 0, 160, 90), 100);
  const control: NativeRtcVideoControl = {
    async open() {
      await host.setLocalDescription(await host.createOffer());
      await new Promise<void>((resolve) => {
        if (host.iceGatheringState === "complete") return resolve();
        host.onicegatheringstatechange = () => {
          if (host.iceGatheringState === "complete") resolve();
        };
      });
      for (const listener of signals) listener({ kind: "offer", sdp: host.localDescription!.sdp });
      return {
        sessionId: "s".repeat(32),
        ...(transport
          ? {
              transport,
              iceServers: [
                {
                  urls: "turn:example.invalid:3478",
                  username: "short-lived",
                  credential: "host-issued",
                },
              ],
            }
          : {}),
      };
    },
    async signal(value) {
      if (value.kind === "answer")
        await host.setRemoteDescription({ type: "answer", sdp: value.sdp });
      else if (value.kind === "candidate") await host.addIceCandidate(value);
      return true;
    },
    onSignal(listener) {
      signals.add(listener);
      return () => signals.delete(listener);
    },
    onEnded(listener) {
      ended.add(listener);
      return () => ended.delete(listener);
    },
    async close() {
      clearInterval(pump);
      for (const track of source.getTracks()) track.stop();
      host.close();
    },
  };
  return {
    control,
    host,
    signals,
    end: () => {
      for (const listener of ended) listener();
    },
  };
}

test.each([undefined, "relay" as const])(
  "exact native control (%s) receives direct video and disposes it on host ending",
  async (transport) => {
    const fixture = controlFixture(transport);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    document.body.append(video);
    let viewer: Awaited<ReturnType<typeof openNativeRtcVideo>> | undefined;
    try {
      viewer = await openNativeRtcVideo(fixture.control, undefined, transport);
      video.srcObject = viewer.stream;
      await video.play();
      await vi.waitFor(() => expect(video.readyState).toBeGreaterThanOrEqual(2));
      expect(video.videoWidth).toBe(160);
      const pixels = document.createElement("canvas");
      pixels.width = 1;
      pixels.height = 1;
      const context = pixels.getContext("2d")!;
      context.drawImage(video, 0, 0, 1, 1);
      expect(context.getImageData(0, 0, 1, 1).data[1]).toBeGreaterThan(70);
      const report = await fixture.host.getStats();
      const pairs: RTCIceCandidatePairStats[] = [];
      report.forEach((stat) => {
        if (stat.type === "candidate-pair" && stat.nominated && stat.state === "succeeded")
          pairs.push(stat);
      });
      expect(pairs).toHaveLength(1);
      const pair = pairs[0]!;
      expect(report.get(pair.localCandidateId)?.candidateType).toBe("host");
      expect(report.get(pair.remoteCandidateId)?.candidateType).toBe("host");
      fixture.end();
      expect(viewer.stream.getVideoTracks()[0]!.readyState).toBe("ended");
      expect(fixture.signals.size).toBe(0);
    } finally {
      await viewer?.close();
      await fixture.control.close();
      video.remove();
    }
  },
);

test("failed optional media admission preserves authorized PNG/input channel", async () => {
  const capture = vi.fn(async () => new Uint8Array([1]));
  const input = vi.fn(async () => {});
  const close = vi.fn();
  const mediaClose = vi.fn(async () => {});
  const channel = {
    binding: {},
    viewport: { width: 1, height: 1 },
    capture,
    input,
    close,
    video: {
      open: vi.fn(async () => {
        throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      }),
      signal: vi.fn(),
      onSignal: () => () => {},
      onEnded: () => () => {},
      close: mediaClose,
    },
  } as unknown as NativeSimulatorChannel;
  const wrapped = await attachNativeVideo(channel);
  expect(wrapped.videoStream).toBeNull();
  await vi.waitFor(() => expect(mediaClose).toHaveBeenCalled());
  await wrapped.capture({ width: 1, height: 1 });
  await wrapped.input({ kind: "text", text: "ok" });
  expect(capture).toHaveBeenCalled();
  expect(input).toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

test("PNG and input work during pending media admission; abort closes it", async () => {
  const abort = new AbortController();
  const mediaClose = vi.fn(async () => {});
  const close = vi.fn();
  const capture = vi.fn(async () => new Uint8Array([1]));
  const input = vi.fn(async () => {});
  const channel = {
    binding: {},
    viewport: { width: 1, height: 1 },
    close,
    capture,
    input,
    video: {
      open: () => new Promise(() => {}),
      signal: vi.fn(),
      onSignal: () => () => {},
      onEnded: () => () => {},
      close: mediaClose,
    },
  } as unknown as NativeSimulatorChannel;
  const wrapped = await attachNativeVideo(channel, abort.signal);
  await wrapped.capture({ width: 1, height: 1 });
  await wrapped.input({ kind: "text", text: "ok" });
  expect(capture).toHaveBeenCalledOnce();
  expect(input).toHaveBeenCalledOnce();
  abort.abort();
  await vi.waitFor(() => expect(mediaClose).toHaveBeenCalledOnce());
  expect(close).toHaveBeenCalledOnce();
});

test("background media notifies only the current channel and disposes on close", async () => {
  const fixture = controlFixture();
  const channel = {
    binding: {},
    viewport: { width: 160, height: 90 },
    close: vi.fn(),
    video: fixture.control,
  } as unknown as NativeSimulatorChannel;
  const wrapped = await attachNativeVideo(channel);
  const listener = vi.fn();
  const off = wrapped.onVideoStream!(listener);
  try {
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
    const stream = listener.mock.calls[0]![0] as MediaStream;
    expect(stream.getVideoTracks()[0]!.readyState).toBe("live");
    wrapped.close();
    expect(stream.getVideoTracks()[0]!.readyState).toBe("ended");
    expect(listener).toHaveBeenCalledOnce();
  } finally {
    off();
    wrapped.close();
    await fixture.control.close();
  }
});

test("paid relay retry is explicit and closes LAN before its new admission", async () => {
  for (const enabled of [false, true]) {
    const order: string[] = [];
    const channel = {
      binding: {},
      viewport: { width: 1, height: 1 },
      close: vi.fn(),
      video: {
        open: async (options?: { transport?: "relay" }) => {
          order.push(options?.transport ?? "lan");
          throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
        },
        signal: vi.fn(),
        onSignal: () => () => {},
        onEnded: () => () => {},
        close: async () => {
          order.push("close");
        },
      },
    } as unknown as NativeSimulatorChannel;
    const wrapped = await attachNativeVideo(channel, undefined, enabled);
    await vi.waitFor(() =>
      expect(order).toEqual(enabled ? ["lan", "close", "relay", "close"] : ["lan", "close"]),
    );
    wrapped.close();
  }
});

test("timed-out native admission leaves PNG usable and does not start relay", async () => {
  const open = vi.fn(async () => {
    throw new Error("PREVIEW_CONNECTION_TIMEOUT");
  });
  const capture = vi.fn(async () => new Uint8Array([1]));
  const close = vi.fn();
  const channel = {
    binding: {},
    viewport: { width: 1, height: 1 },
    close,
    capture,
    video: {
      open,
      signal: vi.fn(),
      onSignal: () => () => {},
      onEnded: () => () => {},
      close: vi.fn(async () => {}),
    },
  } as unknown as NativeSimulatorChannel;
  const wrapped = await attachNativeVideo(channel, undefined, true);
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  await wrapped.capture({ width: 1, height: 1 });
  expect(capture).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  wrapped.close();
});

test("relay admission rejects missing TURN credentials and downgrade", async () => {
  for (const result of [
    { sessionId: "s".repeat(32) },
    {
      sessionId: "s".repeat(32),
      transport: "relay" as const,
      iceServers: [{ urls: "stun:example.invalid" }],
    },
  ]) {
    const control: NativeRtcVideoControl = {
      open: async () => result,
      signal: vi.fn(),
      onSignal: () => () => {},
      onEnded: () => () => {},
      close: vi.fn(async () => {}),
    };
    await expect(openNativeRtcVideo(control, undefined, "relay")).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(control.close).toHaveBeenCalledOnce();
  }
});

test("only host-issued remote admission configures TURN with direct ICE allowed", async () => {
  const configure = vi.spyOn(RTCPeerConnection.prototype, "setConfiguration");
  const abort = new AbortController();
  const servers = [
    { urls: "turn:example.invalid:3478", username: "short-lived", credential: "host-issued" },
  ];
  const control: NativeRtcVideoControl = {
    open: async () => ({ sessionId: "s".repeat(32), transport: "relay", iceServers: servers }),
    signal: vi.fn(),
    onSignal: () => () => {},
    onEnded: () => () => {},
    close: vi.fn(async () => {}),
  };
  const opening = openNativeRtcVideo(control, abort.signal, "relay");
  const rejected = expect(opening).rejects.toThrow("PREVIEW_DISCONNECTED");
  try {
    await vi.waitFor(() =>
      expect(configure).toHaveBeenCalledWith({ iceServers: servers, iceTransportPolicy: "all" }),
    );
    abort.abort();
    await rejected;
  } finally {
    abort.abort();
    configure.mockRestore();
  }
});
