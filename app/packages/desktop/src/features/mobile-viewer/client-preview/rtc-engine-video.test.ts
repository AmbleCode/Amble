import { describe, expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
vi.mock("electron", () => ({ app: {}, BrowserWindow: vi.fn(), ipcMain: {} }));
vi.mock("electron-log/main", () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("./rtc-local-channel.js", () => ({ openRtcLocalPreviewChannel: vi.fn() }));
import { rtcPeerPageHtml } from "./rtc-engine.js";

describe("authored preview video sender", () => {
  it("escapes script terminators in session IDs and ICE credentials", () => {
    const injected = "</script><script>globalThis.compromised=true</script>";
    const html = rtcPeerPageHtml(injected, [
      { urls: ["turn:relay.example:3478"], credential: injected },
    ]);
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(JSON.parse(html.match(/const sessionId = (.*);/)![1]!)).toBe(injected);
  });
  it("negotiates an empty video slot, attaches only after admitted pixels and converts BGRA", async () => {
    let command!: (_event: unknown, input: unknown) => Promise<void>;
    const pixels: unknown[] = [];
    const track = { contentHint: "", requestFrame: vi.fn(), stop: vi.fn() };
    const sender = {
      track: null as unknown,
      replaceTrack: vi.fn(async (next: unknown) => {
        sender.track = next;
      }),
    };
    const transceiver = vi.fn(() => ({ sender }));
    class Peer {
      localDescription = { sdp: "offer" };
      createDataChannel = () => ({});
      addTransceiver = transceiver;
      createOffer = async () => ({ sdp: "offer" });
      setLocalDescription = async () => undefined;
      close = vi.fn();
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        putImageData: (image: unknown) => pixels.push(image),
        clearRect: vi.fn(),
      }),
      captureStream: () => ({ getVideoTracks: () => [track] }),
    };
    const send = vi.fn();
    const html = rtcPeerPageHtml("session");
    runInNewContext(html.split("<script>")[1].split("</script>")[0], {
      require: () => ({
        ipcRenderer: {
          send,
          on: (_name: string, fn: typeof command) => {
            command = fn;
          },
        },
      }),
      RTCPeerConnection: Peer,
      document: { createElement: () => canvas },
      window: { addEventListener: vi.fn() },
      ImageData: class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      },
      Uint8Array,
      Uint8ClampedArray,
      ArrayBuffer,
      setInterval: () => 1,
      clearInterval: vi.fn(),
    });
    expect(transceiver).toHaveBeenCalledWith("video", { direction: "sendonly" });
    expect(sender.replaceTrack).not.toHaveBeenCalled();
    await command(
      {},
      {
        sessionId: "wrong",
        kind: "video-frame",
        width: 1,
        height: 1,
        pixels: new Uint8Array([1, 2, 3, 255]),
      },
    );
    expect(pixels).toHaveLength(0);
    await command(
      {},
      {
        sessionId: "session",
        kind: "video-frame",
        width: 1,
        height: 1,
        pixels: new Uint8Array([1, 2, 3, 255]),
      },
    );
    expect(pixels[0]).toMatchObject({ data: new Uint8ClampedArray([3, 2, 1, 255]) });
    expect(sender.replaceTrack).toHaveBeenCalledWith(track);
    expect(track.requestFrame).toHaveBeenCalledOnce();
    await command({}, { sessionId: "session", kind: "video-stop" });
    expect(sender.track).toBeNull();
    await command(
      {},
      {
        sessionId: "session",
        kind: "video-frame",
        width: 1921,
        height: 1,
        pixels: new Uint8Array(),
      },
    );
    expect(send).toHaveBeenCalledWith("lyre:preview-rtc:event", {
      sessionId: "session",
      kind: "ended",
    });
  });
  it("decodes an exact Android unit into the existing canvas video track", async () => {
    let command!: (_event: unknown, input: unknown) => Promise<void>;
    const sent: unknown[] = [];
    const closed = vi.fn();
    const track = { contentHint: "", requestFrame: vi.fn(), stop: vi.fn() };
    const sender = {
      track: null as unknown,
      replaceTrack: vi.fn(async (next: unknown) => {
        sender.track = next;
      }),
    };
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage, clearRect: vi.fn() }),
      captureStream: () => ({ getVideoTracks: () => [track] }),
    };
    class Peer {
      localDescription = { sdp: "offer" };
      createDataChannel = () => ({});
      addTransceiver = () => ({ sender });
      createOffer = async () => ({ sdp: "offer" });
      setLocalDescription = async () => undefined;
      close = vi.fn();
    }
    class Decoder {
      constructor(private readonly callbacks: { output(frame: unknown): void }) {}
      private width = 0;
      private height = 0;
      configure(config: { codedWidth: number; codedHeight: number }) {
        this.width = config.codedWidth;
        this.height = config.codedHeight;
      }
      decode(chunk: { timestamp: number }) {
        this.callbacks.output({
          displayWidth: this.width,
          displayHeight: this.height,
          timestamp: chunk.timestamp,
          close: closed,
        });
      }
      close() {}
    }
    class Chunk {
      constructor(readonly input: { timestamp: number }) {
        return input as Chunk;
      }
    }
    const html = rtcPeerPageHtml("session");
    runInNewContext(html.split("<script>")[1].split("</script>")[0], {
      require: () => ({
        ipcRenderer: {
          send: (_name: string, value: unknown) => sent.push(value),
          on: (_name: string, fn: typeof command) => {
            command = fn;
          },
        },
      }),
      RTCPeerConnection: Peer,
      VideoDecoder: Decoder,
      EncodedVideoChunk: Chunk,
      document: { createElement: () => canvas },
      window: { addEventListener: vi.fn() },
      Uint8Array,
      Uint8ClampedArray,
      ArrayBuffer,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    });
    await command(
      {},
      {
        kind: "android-unit",
        sessionId: "session",
        sourceId: "s",
        sequence: 0,
        codec: "avc1.42e01e",
        format: "annex-b",
        width: 1080,
        height: 2400,
        bytes: new Uint8Array([0, 0, 0, 1, 0x65, 1]),
        keyframe: true,
        timestampUs: 1000,
        timestampOrigin: "host-arrival",
        discontinuity: false,
        configurationGeneration: 1,
      },
    );
    expect(sent).toContainEqual({
      sessionId: "session",
      kind: "video-painted",
      sourceId: "s",
      sequence: 0,
    });
    expect(sender.replaceTrack).toHaveBeenCalledWith(track);
    expect([canvas.width, canvas.height]).toEqual([864, 1920]);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 864, 1920);
    expect(track.requestFrame).toHaveBeenCalled();
    expect(closed).toHaveBeenCalledOnce();
  });
});

describe("previous-release data channel labels", () => {
  it("opens the negotiation channel with the v0.2.0 label and accepts the v0.2.0 and pre-rename preview channel labels", () => {
    const html = rtcPeerPageHtml("session-1");
    expect(html).toContain('createDataChannel("amble-preview-negotiation")');
    expect(html).toContain('channel.label === "lyre-preview-v1"');
    expect(html).toContain('channel.label === "amble-preview-v1"');
  });
});
