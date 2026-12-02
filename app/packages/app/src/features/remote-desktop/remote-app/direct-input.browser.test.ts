import { DIRECT_INPUT_CHANNEL } from "@getpaseo/protocol/remote-desktop";
import { expect, test, vi } from "vitest";
import { applyRemoteSignal, createWebRtcPeer } from "./signals";

/** A real WebRTC pair: the offerer stands in for the host's capture page. */
test("input sent by the viewer peer arrives on the host's channel, in order", async () => {
  const host = new RTCPeerConnection();
  const viewer = createWebRtcPeer()!;
  const received: string[] = [];
  try {
    const channel = host.createDataChannel(DIRECT_INPUT_CHANNEL, { ordered: true });
    channel.addEventListener("message", (event) => void received.push(String(event.data)));
    viewer.setIceCandidateHandler(({ candidate }) => {
      if (candidate) void host.addIceCandidate(candidate as RTCIceCandidateInit);
    });
    const early: RTCIceCandidate[] = [];
    let answered = false;
    host.onicecandidate = (event) => {
      if (!event.candidate) return;
      if (answered) void viewer.addIceCandidate(event.candidate.toJSON() as { candidate: string });
      else early.push(event.candidate);
    };
    await host.setLocalDescription(await host.createOffer());
    const answer = await applyRemoteSignal(viewer, {
      kind: "offer",
      sdp: host.localDescription!.sdp,
    });
    if (answer?.kind !== "answer") throw new Error("no answer");
    await host.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    answered = true;
    for (const candidate of early)
      await viewer.addIceCandidate(candidate.toJSON() as { candidate: string });
    await vi.waitFor(() => expect(viewer.sendInput!("0")).toBe(true), { timeout: 15_000 });
    for (let index = 1; index < 200; index += 1) viewer.sendInput!(String(index));
    await vi.waitFor(() => expect(received).toHaveLength(200), { timeout: 15_000 });
    expect(received).toEqual(Array.from({ length: 200 }, (_, index) => String(index)));
  } finally {
    viewer.close();
    host.close();
  }
}, 40_000);
