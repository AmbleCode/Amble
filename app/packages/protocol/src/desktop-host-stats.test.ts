import { describe, expect, it } from "vitest";
import {
  buildHostStatsMessage,
  classifyEncoderImplementation,
  HOST_STATS_MAX_MESSAGE_LENGTH,
  parseHostStats,
} from "./desktop-host-stats.js";

describe("parseHostStats", () => {
  it("accepts a bounded sample", () => {
    const text = JSON.stringify({
      type: "host-stats",
      encoder: "hardware",
      codec: "h264",
      encodeMs: 4.2,
      fps: 59,
    });
    expect(parseHostStats(text)).toEqual({
      type: "host-stats",
      encoder: "hardware",
      codec: "h264",
      encodeMs: 4.2,
      fps: 59,
    });
  });

  it.each([
    ["not json", "{"],
    ["another message type", JSON.stringify({ type: "input-protected", protected: true })],
    ["unknown codec", JSON.stringify({ type: "host-stats", codec: "mpeg2" })],
    ["negative time", JSON.stringify({ type: "host-stats", encodeMs: -1 })],
    ["huge time", JSON.stringify({ type: "host-stats", encodeMs: 5_000 })],
    [
      "oversized",
      JSON.stringify({ type: "host-stats", pad: "x".repeat(HOST_STATS_MAX_MESSAGE_LENGTH) }),
    ],
  ])("drops %s", (_name, text) => {
    expect(parseHostStats(text)).toBeNull();
  });

  it("drops binary and non-text messages", () => {
    expect(parseHostStats(new ArrayBuffer(8))).toBeNull();
    expect(parseHostStats(null)).toBeNull();
  });

  it("never carries an implementation string through", () => {
    const parsed = parseHostStats(
      JSON.stringify({
        type: "host-stats",
        encoder: "software",
        implementation: "libvpx 1.2.3 C:\\build",
      }),
    );
    expect(parsed).toEqual({ type: "host-stats", encoder: "software" });
  });
});

describe("classifyEncoderImplementation", () => {
  it.each([
    // Measured on Windows, Electron 44 / Chromium 152.
    ["MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)", true, "hardware"],
    ["MediaFoundationVideoEncodeAccelerator (AMDh265Encoder)", true, "hardware"],
    ["libvpx", false, "software"],
    ["libaom", false, "software"],
    ["OpenH264", false, "software"],
    // Not measured here: never guessed beyond the names.
    ["ExternalEncoder", true, "hardware"],
    ["ExternalEncoder", false, undefined],
    ["ExternalEncoder", undefined, undefined],
    ["SomethingNew", true, undefined],
    ["", true, undefined],
  ])("%s (power efficient %s) is %s", (name, powerEfficient, expected) => {
    expect(classifyEncoderImplementation(name, powerEfficient)).toBe(expected);
  });

  it("is undefined for non-strings and oversized strings", () => {
    expect(classifyEncoderImplementation(undefined)).toBeUndefined();
    expect(classifyEncoderImplementation(42)).toBeUndefined();
    expect(classifyEncoderImplementation("x".repeat(500))).toBeUndefined();
  });
});

describe("buildHostStatsMessage", () => {
  it("builds a message the parser accepts", () => {
    const message = buildHostStatsMessage(
      {
        implementation: "MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)",
        powerEfficient: true,
        codec: "H264",
        encodeMs: 3.456,
        fps: 59.94,
        width: 3440.7,
        height: 1440,
        limited: "none",
      },
      classifyEncoderImplementation,
    );
    expect(message).toEqual({
      type: "host-stats",
      encoder: "hardware",
      codec: "h264",
      encodeMs: 3.5,
      fps: 59.9,
      width: 3440,
      height: 1440,
      limited: "none",
    });
    expect(parseHostStats(JSON.stringify(message))).toEqual(message);
  });

  it("leaves out every unknown, unbounded or unrecognised value and never the raw string", () => {
    const message = buildHostStatsMessage(
      {
        implementation: "SomethingNew C:\\secret",
        codec: "MPEG2",
        encodeMs: Number.NaN,
        fps: 9_999,
        width: 100,
        limited: "credentials",
      },
      classifyEncoderImplementation,
    );
    expect(message).toEqual({ type: "host-stats" });
    expect(JSON.stringify(message)).not.toContain("secret");
  });
});
