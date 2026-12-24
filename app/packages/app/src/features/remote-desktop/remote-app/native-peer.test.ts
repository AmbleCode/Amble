import { describe, expect, test } from "vitest";
import { runInNewContext } from "node:vm";
import {
  NATIVE_PEER_MAX_MESSAGE_BYTES,
  encodeNativePeerIce,
  encodeNativePeerSignal,
  nativePeerPage,
  parseNativePeerMessage,
} from "./native-peer";

describe("native peer page", () => {
  test("desktop audio playback mutes immediately when hidden or inactive; app playback stays muted", () => {
    for (const audio of [false, true]) {
      const video = { muted: true, srcObject: null, play: () => Promise.resolve() };
      const document = {
        hidden: false,
        getElementById: () => video,
        addEventListener: (_name: string, callback: () => void) => {
          visibility = callback;
        },
      };
      let visibility = () => {};
      let peer!: { ontrack?: (event: { streams: object[] }) => void };
      const window = { ReactNativeWebView: { postMessage: () => {} } } as {
        ReactNativeWebView: { postMessage(): void };
        __ambleRemoteAppSignal(signal: { kind: string; sdp: string }): void;
        ambleSetDesktopAudioActive(active: boolean): void;
      };
      const script =
        nativePeerPage({ control: false, audio }).match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
      runInNewContext(script, {
        document,
        window,
        setTimeout: () => 1,
        clearTimeout: () => undefined,
        RTCPeerConnection: function () {
          peer = { setRemoteDescription: () => new Promise(() => {}) } as typeof peer;
          return peer;
        },
      });
      window.__ambleRemoteAppSignal({ kind: "offer", sdp: "offer" });
      peer.ontrack?.({ streams: [{ getAudioTracks: () => [{ readyState: "live" }] }] });
      expect(video.muted).toBe(!audio);
      window.ambleSetDesktopAudioActive(false);
      expect(video.muted).toBe(true);
      window.ambleSetDesktopAudioActive(true);
      expect(video.muted).toBe(!audio);
      document.hidden = true;
      visibility();
      expect(video.muted).toBe(true);
    }
  });
  test("answers the host offer and reports readiness and transport state", () => {
    const page = nativePeerPage({ control: false });
    expect(page).toContain("new RTCPeerConnection({ iceServers: iceServers })");
    expect(page).toContain("window.__ambleRemoteAppSignal");
    expect(page).toContain("window.__ambleRemoteAppIce");
    expect(page).toContain('type: "answer"');
    expect(page).toContain('type: "ready"');
    expect(page).toContain('type: "state"');
    expect(page).toContain("STREAM_UNAVAILABLE");
  });

  test("attaches pointer, key and wheel capture only for a control session", () => {
    const view = nativePeerPage({ control: false });
    expect(view).not.toContain('addEventListener("keydown"');
    expect(view).not.toContain('addEventListener("wheel"');
    expect(view).not.toContain('addEventListener("pointerdown"');
    const control = nativePeerPage({ control: true });
    expect(control).toContain('addEventListener("keydown"');
    expect(control).toContain('addEventListener("keyup"');
    expect(control).toContain('addEventListener("wheel"');
    expect(control).toContain('addEventListener("pointerdown"');
    expect(control).toContain('addEventListener("pointercancel", releasePointer)');
    expect(control).toContain("normalized(event) || lastPoint");
    expect(control).toContain('space: "normalized"');
  });

  test("adds bounded local pinch zoom only for the desktop page", () => {
    expect(nativePeerPage({ control: false })).not.toContain("window.ambleSetDesktopZoom");
    const desktop = nativePeerPage({ control: true, zoom: true });
    expect(desktop).toContain("window.ambleSetDesktopZoom");
    expect(desktop).toContain("event.touches.length !== 2");
    expect(desktop).toContain("releasePointer({ pointerId: -1 })");
    const script = desktop.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
    expect(() => new Function(script)).not.toThrow();
  });
});

describe("native peer messages", () => {
  test("accepts the bounded shapes the page sends", () => {
    expect(parseNativePeerMessage(JSON.stringify({ type: "ready" }))).toEqual({ type: "ready" });
    expect(parseNativePeerMessage(JSON.stringify({ type: "zoom", scale: 2.5 }))).toEqual({
      type: "zoom",
      scale: 2.5,
    });
    expect(parseNativePeerMessage(JSON.stringify({ type: "zoom", scale: 5 }))).toBeNull();
    expect(
      parseNativePeerMessage(
        JSON.stringify({ type: "answer", signal: { kind: "answer", sdp: "v=0" } }),
      ),
    ).toEqual({ type: "answer", signal: { kind: "answer", sdp: "v=0" } });
    expect(
      parseNativePeerMessage(
        JSON.stringify({
          type: "candidate",
          signal: { kind: "candidate", candidate: "candidate:1", sdpMid: "0" },
        }),
      ),
    ).toMatchObject({ type: "candidate" });
    expect(
      parseNativePeerMessage(
        JSON.stringify({ type: "input", event: { kind: "key", key: "Space", down: true } }),
      ),
    ).toEqual({ type: "input", event: { kind: "key", key: "Space", down: true } });
    expect(parseNativePeerMessage(JSON.stringify({ type: "state", state: "failed" }))).toEqual({
      type: "state",
      state: "failed",
    });
    expect(
      parseNativePeerMessage(JSON.stringify({ type: "error", code: "STREAM_UNAVAILABLE" })),
    ).toEqual({ type: "error", code: "STREAM_UNAVAILABLE" });
  });

  test("drops malformed, unknown, oversized and over-specified messages", () => {
    expect(parseNativePeerMessage("not json")).toBeNull();
    expect(parseNativePeerMessage(JSON.stringify({ type: "unknown" }))).toBeNull();
    expect(parseNativePeerMessage(JSON.stringify({ type: "ready", extra: 1 }))).toBeNull();
    expect(
      parseNativePeerMessage(
        JSON.stringify({ type: "answer", signal: { kind: "answer", sdp: "" } }),
      ),
    ).toBeNull();
    expect(parseNativePeerMessage(JSON.stringify({ type: "state", state: "closed" }))).toBeNull();
    expect(parseNativePeerMessage("x".repeat(NATIVE_PEER_MAX_MESSAGE_BYTES + 1))).toBeNull();
    expect(parseNativePeerMessage(undefined)).toBeNull();
    expect(
      parseNativePeerMessage(JSON.stringify({ type: "input", event: { kind: "pointer" } })),
    ).toBeNull();
  });
});

describe("native peer signal injection", () => {
  test("encodes a validated signal as a self-contained script", () => {
    const script = encodeNativePeerSignal({ kind: "offer", sdp: "v=0\r\n" });
    expect(script.startsWith("window.__ambleRemoteAppSignal(")).toBe(true);
    expect(script.endsWith("); true;")).toBe(true);
    expect(script).toContain(JSON.stringify({ kind: "offer", sdp: "v=0\r\n" }));
  });

  test("encodes only schema-valid ICE servers", () => {
    const script = encodeNativePeerIce([
      { urls: "turn:relay.example", username: "user", credential: "secret" },
      { urls: "stun:stun.example" },
    ]);
    expect(script.startsWith("window.__ambleRemoteAppIce(")).toBe(true);
    expect(script.endsWith("); true;")).toBe(true);
    expect(script).toContain('"turn:relay.example"');
    expect(script).toContain('"stun:stun.example"');
    // An invalid entry is dropped rather than injected.
    const filtered = encodeNativePeerIce([
      { urls: "turn:relay.example", username: "u", credential: "c", extra: true } as never,
    ]);
    expect(filtered).not.toContain("turn:relay.example");
  });
});
