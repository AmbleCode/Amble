import { expect, test } from "vitest";
import { createAndroidVideoAccessUnitAssembler } from "./android-video-access-units.js";
import type { AndroidVideoPacket } from "./android-video.js";

class Writer {
  bits = "";
  u(value: number, count: number) {
    this.bits += value.toString(2).padStart(count, "0");
    return this;
  }
  ue(value: number) {
    const bits = (value + 1).toString(2);
    this.bits += "0".repeat(bits.length - 1) + bits;
    return this;
  }
  end() {
    this.bits += "1";
    this.bits = this.bits.padEnd(Math.ceil(this.bits.length / 8) * 8, "0");
    return Uint8Array.from(this.bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  }
}
function packet(type: number, sequence: number, data: Uint8Array): AndroidVideoPacket {
  const escaped: number[] = [];
  let zeros = 0;
  for (const byte of data) {
    if (zeros === 2 && byte <= 3) {
      escaped.push(3);
      zeros = 0;
    }
    escaped.push(byte);
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return {
    codec: "h264",
    format: "annex-b",
    bytes: Uint8Array.from([0, 0, 0, 1, 0x60 | type, ...escaped]),
    nalType: type,
    sequence,
  };
}
function sps(sequence = 0, widthMbs = 1) {
  return packet(
    7,
    sequence,
    new Writer()
      .u(66, 8)
      .u(0, 8)
      .u(30, 8)
      .ue(0)
      .ue(0)
      .ue(0)
      .ue(0)
      .ue(1)
      .u(0, 1)
      .ue(widthMbs - 1)
      .ue(0)
      .u(1, 1)
      .u(1, 1)
      .u(0, 1)
      .u(0, 1)
      .end(),
  );
}
function pps(sequence = 1) {
  return packet(
    8,
    sequence,
    new Writer()
      .ue(0)
      .ue(0)
      .u(0, 1)
      .u(0, 1)
      .ue(0)
      .ue(0)
      .ue(0)
      .u(0, 1)
      .u(0, 2)
      .ue(0)
      .ue(0)
      .ue(0)
      .u(1, 1)
      .u(0, 1)
      .u(0, 1)
      .end(),
  );
}
function slice(sequence: number, frame: number, key = false, firstMb = 0, sliceType = key ? 2 : 0) {
  const writer = new Writer().ue(firstMb).ue(sliceType).ue(0).u(frame, 4);
  if (key) writer.ue(0);
  return packet(key ? 5 : 1, sequence, writer.u(frame, 4).end());
}
function ready() {
  const assembler = createAndroidVideoAccessUnitAssembler({
    width: 16,
    height: 16,
    nowMicros: () => 123,
  });
  assembler.push(sps());
  assembler.push(pps());
  return assembler;
}

test("emits IDR with codec configuration and monotonic honest host timestamps", () => {
  const assembler = ready();
  expect(assembler.push(slice(2, 0, true))).toEqual([]);
  const [key] = assembler.push(slice(3, 1));
  expect(key).toMatchObject({
    codec: "avc1.42001e",
    keyframe: true,
    width: 16,
    height: 16,
    timestampUs: 123,
    timestampOrigin: "host-arrival",
    discontinuity: true,
    sequence: 0,
  });
  expect(key!.bytes.length).toBe(
    sps().bytes.length + pps().bytes.length + slice(2, 0, true).bytes.length,
  );
  expect(assembler.push(slice(4, 2))[0]).toMatchObject({
    keyframe: false,
    timestampUs: 124,
    discontinuity: false,
  });
});

test("joins multiple slices and waits for IDR after a packet gap", () => {
  const assembler = ready();
  assembler.push(slice(2, 0, true));
  expect(assembler.push(slice(3, 0, true, 1))).toEqual([]);
  const [key] = assembler.push(slice(4, 1));
  expect(key!.bytes.length).toBe(
    sps().bytes.length +
      pps().bytes.length +
      slice(2, 0, true).bytes.length +
      slice(3, 0, true, 1).bytes.length,
  );
  expect(assembler.push(slice(6, 3))).toEqual([]);
  expect(assembler.push(slice(7, 0, true))).toEqual([]);
  expect(assembler.push(slice(8, 1))[0]).toMatchObject({ keyframe: true, discontinuity: true });
});

test("rejects changed dimensions, malformed metadata, B slices and replayed packets", () => {
  expect(() => ready().push(sps(2, 2))).toThrow("NATIVE_FRAME_INVALID");
  expect(() => ready().push(slice(2, 0, false, 0, 1))).toThrow("NATIVE_FRAME_INVALID");
  expect(() => ready().push(pps(1))).toThrow("NATIVE_FRAME_INVALID");
  expect(() => ready().push(packet(5, 2, new Uint8Array([0])))).toThrow("NATIVE_FRAME_INVALID");
});

test("bounds access-unit slice count instead of accumulating an endless picture", () => {
  const assembler = ready();
  assembler.push(slice(2, 0, true));
  expect(() => {
    for (let i = 0; i < 257; i++) assembler.push(slice(i + 3, 0, true, 1));
  }).toThrow("NATIVE_FRAME_TOO_LARGE");
});

test("configuration changes invalidate predictive pictures and require a new IDR", () => {
  const assembler = ready();
  assembler.push(slice(2, 0, true));
  const updated = sps(3);
  updated.bytes[7] = 31;
  expect(assembler.push(updated)[0]).toMatchObject({ configurationGeneration: 1 });
  expect(assembler.push(slice(4, 1))).toEqual([]);
  assembler.push(slice(5, 0, true));
  expect(assembler.push(slice(6, 1))[0]).toMatchObject({
    codec: "avc1.42001f",
    configurationGeneration: 2,
    keyframe: true,
    discontinuity: true,
  });
  assembler.reset();
  expect(assembler.push(slice(7, 2))).toEqual([]);
});
