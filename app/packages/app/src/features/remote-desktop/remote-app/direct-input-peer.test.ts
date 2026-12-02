import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, test, vi } from "vitest";
import { encodeNativePeerInput, nativePeerPage, parseNativePeerMessage } from "./native-peer";
import { createWebRtcPeer } from "./signals";

const key = { kind: "key", key: "a", down: true } as const;

function fakeChannel(label = "amble-input-v1") {
  return {
    label,
    readyState: "connecting",
    send: vi.fn(),
    onopen: null as null | (() => void),
    onclose: null as null | (() => void),
  };
}

describe("viewer direct input channel", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("the browser peer sends only on the host's open input channel", () => {
    const browserPeer = { ondatachannel: null as null | ((event: unknown) => void) };
    vi.stubGlobal("RTCPeerConnection", function FakeRTCPeerConnection() {
      return browserPeer;
    });
    const peer = createWebRtcPeer()!;
    expect(peer.sendInput!("x")).toBe(false);
    const other = fakeChannel("something-else");
    other.readyState = "open";
    browserPeer.ondatachannel?.({ channel: other });
    expect(peer.sendInput!("x")).toBe(false);
    const channel = fakeChannel();
    browserPeer.ondatachannel?.({ channel });
    expect(peer.sendInput!("x")).toBe(false);
    channel.readyState = "open";
    expect(peer.sendInput!("x")).toBe(true);
    channel.send.mockImplementationOnce(() => {
      throw new Error("closing");
    });
    expect(peer.sendInput!("y")).toBe(false);
    expect(other.send).not.toHaveBeenCalled();
  });

  test("the phone page reports the channel, sends on it and hands back what it cannot send", () => {
    const posted: string[] = [];
    let peer!: { ondatachannel?: (event: unknown) => void };
    const window = {
      ReactNativeWebView: { postMessage: (message: string) => void posted.push(message) },
    } as {
      ReactNativeWebView: { postMessage(message: string): void };
      __lyreRemoteAppSignal(signal: { kind: string; sdp: string }): void;
      ambleSendDesktopInput(event: unknown): void;
    };
    const context = {
      document: {
        hidden: false,
        getElementById: () => ({ muted: true, play: () => Promise.resolve() }),
        addEventListener: () => {},
      },
      window,
      setTimeout: () => 1,
      clearTimeout: () => {},
      RTCPeerConnection: function () {
        peer = { setRemoteDescription: () => new Promise(() => {}) } as typeof peer;
        return peer;
      },
    };
    runInNewContext(
      nativePeerPage({ control: false }).match(/<script>([\s\S]*?)<\/script>/)![1]!,
      context,
    );
    const messages = () => posted.map((message) => parseNativePeerMessage(message));
    runInNewContext(encodeNativePeerInput(key), context);
    expect(messages()).toEqual([{ type: "input-unsent", event: key }]);
    window.__lyreRemoteAppSignal({ kind: "offer", sdp: "offer" });
    const channel = fakeChannel();
    peer.ondatachannel?.({ channel });
    channel.readyState = "open";
    channel.onopen?.();
    expect(messages().at(-1)).toEqual({ type: "input-channel", open: true });
    runInNewContext(encodeNativePeerInput(key), context);
    expect(JSON.parse(channel.send.mock.calls[0]![0] as string)).toEqual(key);
    channel.readyState = "closed";
    channel.onclose?.();
    expect(messages().at(-1)).toEqual({ type: "input-channel", open: false });
  });
});
