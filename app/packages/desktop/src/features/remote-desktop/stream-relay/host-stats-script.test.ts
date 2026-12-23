import { runInNewContext } from "node:vm";
import {
  buildHostStatsMessage,
  classifyEncoderImplementation,
} from "@getpaseo/protocol/desktop-host-stats";
import { expect, test, vi } from "vitest";
import { hostStatsScript } from "./host-stats-script.js";

function page() {
  const channel = { readyState: "open", send: vi.fn() };
  const context = runInNewContext(
    `${hostStatsScript()}
({ classify: classifyEncoderImplementation, build: buildHostStatsMessage,
   send: sendHostStats, open(value) { hostStatsChannel = value; } })`,
    {},
  ) as {
    classify: typeof classifyEncoderImplementation;
    build: typeof buildHostStatsMessage;
    send: (sample: object) => void;
    open: (value: unknown) => void;
  };
  return { channel, ...context };
}

test("the embedded page code classifies exactly as the protocol does", () => {
  const embedded = page();
  for (const [name, efficient] of [
    ["MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)", true],
    ["libvpx", false],
    ["libaom", false],
    ["OpenH264", false],
    ["ExternalEncoder", true],
    ["ExternalEncoder", false],
    ["mystery", true],
    [undefined, undefined],
  ] as const)
    expect(embedded.classify(name, efficient)).toBe(classifyEncoderImplementation(name, efficient));
});

test("the embedded builder produces the protocol's message", () => {
  const embedded = page();
  const sample = {
    implementation: "libaom",
    codec: "AV1",
    encodeMs: 12.34,
    fps: 30,
    width: 1920,
    height: 1080,
    limited: "cpu",
  };
  expect(embedded.build(sample, embedded.classify)).toEqual(
    buildHostStatsMessage(sample, classifyEncoderImplementation),
  );
});

test("sends nothing without an open channel and survives a failing send", () => {
  const embedded = page();
  embedded.send({ codec: "H264" });
  const channel = { readyState: "connecting", send: vi.fn() };
  embedded.open(channel);
  embedded.send({ codec: "H264" });
  expect(channel.send).not.toHaveBeenCalled();
  channel.readyState = "open";
  channel.send.mockImplementation(() => {
    throw new Error("closed");
  });
  expect(() => embedded.send({ codec: "H264" })).not.toThrow();
  expect(channel.send).toHaveBeenCalledTimes(1);
});
