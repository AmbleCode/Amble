import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { openHostedRtcViewer } from "./hosted-rtc-viewer";

class FakePeer {
  connectionState = "new";
  localDescription = { sdp: "v=0\r\n" };
  onicecandidate: ((event: { candidate: null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  setConfiguration = vi.fn();
  setRemoteDescription = vi.fn(async () => {});
  addIceCandidate = vi.fn(async () => {});
  createAnswer = vi.fn(async () => ({ type: "answer", sdp: "v=0\r\n" }));
  setLocalDescription = vi.fn(async () => {});
  close = vi.fn();
}

afterEach(() => vi.unstubAllGlobals());

describe("hosted RTC viewer admission", () => {
  it("requires a connected authenticated control client", async () => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    await expect(
      openHostedRtcViewer(
        {
          isConnected: false,
          sendPreviewRtcViewerMessage: vi.fn(),
          subscribeRawMessages: vi.fn(() => () => {}),
        },
        { workspaceId: "w", scriptName: "dev" },
      ),
    ).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  });

  it("closes a host session that opens after the viewer aborts", async () => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    const sent: Array<{ type: string; requestId: string; sessionId?: string }> = [];
    let deliver: ((message: SessionOutboundMessage) => void) | undefined;
    const off = vi.fn();
    const controller = new AbortController();
    const opening = openHostedRtcViewer(
      {
        isConnected: true,
        sendPreviewRtcViewerMessage(message) {
          sent.push(message);
        },
        subscribeRawMessages(handler) {
          deliver = handler;
          return off;
        },
      },
      { workspaceId: "w", scriptName: "dev" },
      controller.signal,
    );
    expect(sent[0]?.type).toBe("preview.rtc.open.request");
    controller.abort();
    await expect(opening).rejects.toThrow();
    deliver?.({
      type: "preview.rtc.open.response",
      payload: {
        requestId: sent[0]!.requestId,
        result: { status: "opened", sessionId: "s".repeat(32) },
      },
    } as SessionOutboundMessage);
    expect(sent.at(-1)).toMatchObject({
      type: "preview.rtc.close.request",
      sessionId: "s".repeat(32),
    });
    expect(off).toHaveBeenCalledTimes(1);
  });

  it("replays an offer delivered before the open response for the exact admitted session", async () => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    const sent: Array<{ type: string; requestId: string; sessionId?: string }> = [];
    let deliver: ((message: SessionOutboundMessage) => void) | undefined;
    const viewer = openHostedRtcViewer(
      {
        isConnected: true,
        sendPreviewRtcViewerMessage(message) {
          sent.push(message);
        },
        subscribeRawMessages(handler) {
          deliver = handler;
          return () => {};
        },
      },
      { workspaceId: "w", scriptName: "dev" },
    );
    const admitted = "a".repeat(32);
    deliver?.({
      type: "preview.rtc.signal",
      payload: { sessionId: "b".repeat(32), signal: { kind: "offer", sdp: "v=0\r\n" } },
    } as SessionOutboundMessage);
    deliver?.({
      type: "preview.rtc.signal",
      payload: { sessionId: admitted, signal: { kind: "offer", sdp: "v=0\r\n" } },
    } as SessionOutboundMessage);
    expect(sent).toHaveLength(1);
    deliver?.({
      type: "preview.rtc.open.response",
      payload: { requestId: sent[0]!.requestId, result: { status: "opened", sessionId: admitted } },
    } as SessionOutboundMessage);
    const opened = await viewer;
    await vi.waitFor(() =>
      expect(sent.some((message) => message.type === "preview.rtc.signal.request")).toBe(true),
    );
    expect(sent.filter((message) => message.type === "preview.rtc.signal.request")).toHaveLength(1);
    await opened.close();
  });
});

it("tries relay after LAN failure only when the host advertises paid RTC", async () => {
  vi.stubGlobal("RTCPeerConnection", FakePeer);
  for (const advertised of [false, true]) {
    let handler: ((message: SessionOutboundMessage) => void) | undefined;
    const transports: Array<string | undefined> = [];
    const client = {
      isConnected: true,
      getLastServerInfoMessage: () => ({
        features: { previewRtcLan: true, previewRtcRelay: advertised },
      }),
      subscribeRawMessages(callback: (message: SessionOutboundMessage) => void) {
        handler = callback;
        return () => {};
      },
      sendPreviewRtcViewerMessage(message: {
        type: string;
        requestId: string;
        transport?: "relay";
      }) {
        if (message.type !== "preview.rtc.open.request") return;
        transports.push(message.transport);
        queueMicrotask(() =>
          handler?.({
            type: "preview.rtc.open.response",
            payload: {
              requestId: message.requestId,
              result: { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" },
            },
          } as SessionOutboundMessage),
        );
      },
    };
    await expect(
      openHostedRtcViewer(client, { workspaceId: "w", scriptName: "dev" }),
    ).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(transports).toEqual(advertised ? [undefined, "relay"] : [undefined]);
  }
});
