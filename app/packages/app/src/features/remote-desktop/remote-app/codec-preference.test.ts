import { describe, expect, it } from "vitest";
import { offeredVideoFamilies, orderAnswerCodecs } from "./codec-preference";

// Shapes taken from a Chromium 152 offer and RTCRtpReceiver.getCapabilities("video").
const OFFER = [
  "v=0",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111",
  "a=rtpmap:111 opus/48000/2",
  "m=video 9 UDP/TLS/RTP/SAVPF 96 97 98 99 100",
  "a=rtpmap:96 VP8/90000",
  "a=rtpmap:97 rtx/90000",
  "a=rtpmap:98 H264/90000",
  "a=rtpmap:99 AV1/90000",
  "a=rtpmap:100 H265/90000",
  "",
].join("\r\n");
const RECEIVER = [
  { mimeType: "video/VP8" },
  { mimeType: "video/rtx" },
  { mimeType: "video/H264", sdpFmtpLine: "profile-level-id=42e01f" },
  { mimeType: "video/AV1" },
  { mimeType: "video/H265" },
  { mimeType: "video/red" },
];

describe("offeredVideoFamilies", () => {
  it("reads codec names from video sections only", () => {
    expect([...offeredVideoFamilies(OFFER)].sort()).toEqual([
      "video/av1",
      "video/h264",
      "video/h265",
      "video/rtx",
      "video/vp8",
    ]);
    expect(offeredVideoFamilies(OFFER).has("video/opus")).toBe(false);
  });

  it("is empty for missing, hostile or oversized text", () => {
    expect(offeredVideoFamilies(undefined).size).toBe(0);
    expect(offeredVideoFamilies(null).size).toBe(0);
    expect(offeredVideoFamilies("x".repeat(200_001)).size).toBe(0);
  });
});

describe("orderAnswerCodecs", () => {
  const offered = offeredVideoFamilies(OFFER);

  it("changes nothing while the preference is off", () => {
    expect(orderAnswerCodecs(RECEIVER, offered, false)).toBeNull();
  });

  it("puts AV1 first and keeps every other codec, RTX and FEC entries included", () => {
    const order = orderAnswerCodecs(RECEIVER, offered, true)!;
    expect(order.map((codec) => codec.mimeType)).toEqual([
      "video/AV1",
      "video/VP8",
      "video/rtx",
      "video/H264",
      "video/H265",
      "video/red",
    ]);
    expect(order).toHaveLength(RECEIVER.length);
  });

  it("does nothing when the host did not offer AV1", () => {
    const withoutAv1 = offeredVideoFamilies(OFFER.replace("a=rtpmap:99 AV1/90000\r\n", ""));
    expect(orderAnswerCodecs(RECEIVER, withoutAv1, true)).toBeNull();
  });

  it("does nothing when this device cannot decode AV1", () => {
    expect(
      orderAnswerCodecs(
        RECEIVER.filter((codec) => codec.mimeType !== "video/AV1"),
        offered,
        true,
      ),
    ).toBeNull();
  });

  it("never prefers H.265, which an offer lists without proving the host can encode it", () => {
    const onlyHevc = offeredVideoFamilies("m=video 9 X 1\r\na=rtpmap:1 H265/90000\r\n");
    expect(
      orderAnswerCodecs([{ mimeType: "video/H265" }, { mimeType: "video/VP8" }], onlyHevc, true),
    ).toBeNull();
  });

  it("does nothing without receiver capabilities", () => {
    expect(orderAnswerCodecs(undefined, offered, true)).toBeNull();
    expect(orderAnswerCodecs([], offered, true)).toBeNull();
  });
});
