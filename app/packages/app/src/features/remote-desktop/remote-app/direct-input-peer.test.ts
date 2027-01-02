import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  encodeNativePeerElevated,
  encodeNativePeerInput,
  nativePeerPage,
  parseNativePeerMessage,
} from "./native-peer";
import { createWebRtcPeer } from "./signals";

const key = { kind: "key", key: "a", down: true } as const;

function fakeChannel(label = "amble-input-v1") {
  return {
    label,
    readyState: "connecting",
    send: vi.fn(),
    onopen: null as null | (() => void),
    onclose: null as null | (() => void),
    onmessage: null as null | ((event: { data: unknown }) => void),
    // The browser peer subscribes; the authored phone page assigns `onmessage`.
    listener: null as null | ((event: { data: unknown }) => void),
    addEventListener(type: string, listener: (event: { data: unknown }) => void) {
      if (type === "message") this.listener = listener;
    },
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

  test("the browser peer reports the host's protected window notices", () => {
    const browserPeer = { ondatachannel: null as null | ((event: unknown) => void) };
    vi.stubGlobal("RTCPeerConnection", function FakeRTCPeerConnection() {
      return browserPeer;
    });
    const peer = createWebRtcPeer()!;
    const seen = vi.fn();
    peer.setInputProtectedHandler!(seen);
    const channel = fakeChannel();
    browserPeer.ondatachannel?.({ channel });
    channel.listener!({ data: JSON.stringify({ type: "input-protected", protected: true }) });
    channel.listener!({ data: "noise" });
    expect(seen.mock.calls).toEqual([[true]]);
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
    // Elevated messages pass through unread, both ways.
    runInNewContext(encodeNativePeerElevated('{"type":"elevated-open"}'), context);
    expect(channel.send.mock.calls[1]![0]).toBe('{"type":"elevated-open"}');
    const end = JSON.stringify({ type: "elevated-end", reason: "closed" });
    channel.onmessage?.({ data: end });
    expect(messages().at(-1)).toEqual({ type: "elevated", data: end });
    const before = posted.length;
    channel.onmessage?.({ data: `{"type":"elevated-${"x".repeat(9000)}` });
    channel.onmessage?.({ data: JSON.stringify({ type: "x".repeat(200) }) });
    expect(posted.length).toBe(before);
    channel.onmessage?.({ data: JSON.stringify({ type: "input-protected", protected: true }) });
    expect(messages().at(-1)).toEqual({ type: "input-protected", protected: true });
    channel.readyState = "closed";
    channel.onclose?.();
    expect(messages().at(-1)).toEqual({ type: "input-channel", open: false });
  });

  test("the browser peer sends elevated messages on the open channel and hears the host's answers", () => {
    const browserPeer = { ondatachannel: null as null | ((event: unknown) => void) };
    vi.stubGlobal("RTCPeerConnection", function FakeRTCPeerConnection() {
      return browserPeer;
    });
    const peer = createWebRtcPeer()!;
    const heard = vi.fn();
    const notices = vi.fn();
    peer.setElevatedHandler!(heard);
    peer.setInputProtectedHandler!(notices);
    expect(peer.sendElevated!("x")).toBe(false);
    const channel = fakeChannel();
    browserPeer.ondatachannel?.({ channel });
    expect(peer.sendElevated!("x")).toBe(false);
    channel.readyState = "open";
    expect(peer.sendElevated!("x")).toBe(true);
    channel.listener!({ data: JSON.stringify({ type: "elevated-end", reason: "closed" }) });
    channel.listener!({ data: JSON.stringify({ type: "input-protected", protected: true }) });
    channel.listener!({ data: JSON.stringify({ type: "elevated-unknown" }) });
    expect(heard).toHaveBeenCalledExactlyOnceWith({ type: "elevated-end", reason: "closed" });
    expect(notices).toHaveBeenCalledExactlyOnceWith(true);
  });
});
