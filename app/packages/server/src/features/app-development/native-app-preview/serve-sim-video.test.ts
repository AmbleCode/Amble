import { expect, test } from "vitest";
import { createServeSimVideoUnits } from "./serve-sim-video.js";

function envelope(tag: number, payload: Buffer): Uint8Array {
  const head = Buffer.alloc(5);
  head.writeUInt32BE(payload.length + 1, 0);
  head[4] = tag;
  return Buffer.concat([head, payload]);
}
const sps = Buffer.from([0x67, 0x64, 0x00, 0x1f, 0xac]);
const pps = Buffer.from([0x68, 0xee, 0x3c, 0x80]);
function avcc(): Uint8Array {
  const head = Buffer.from([1, 0x64, 0x00, 0x1f, 0xff, 0xe1]);
  const s = Buffer.alloc(2);
  s.writeUInt16BE(sps.length);
  const p = Buffer.alloc(2);
  p.writeUInt16BE(pps.length);
  return envelope(1, Buffer.concat([head, s, sps, Buffer.from([1]), p, pps]));
}
function nal(...bytes: number[]): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return Buffer.concat([length, Buffer.from(bytes)]);
}
const START = [0, 0, 0, 1];

test("a key frame carries the parameter sets in Annex-B and names its codec", () => {
  const units = createServeSimVideoUnits({ nowMicros: () => 10 });
  expect(units.push(avcc(), 100, 200)).toBeNull();
  const unit = units.push(envelope(2, nal(0x65, 1, 2)), 100, 200)!;
  expect(unit.codec).toBe("avc1.64001f");
  expect(unit.keyframe).toBe(true);
  expect(unit.discontinuity).toBe(true);
  expect([...unit.bytes]).toEqual([
    ...START,
    ...sps,
    ...START,
    ...pps,
    ...START,
    0x65,
    1,
    2,
  ]);
  expect(unit).toMatchObject({
    width: 100,
    height: 200,
    sequence: 0,
    configurationGeneration: 1,
  });
});

test("delta frames follow a key frame with rising time and no discontinuity", () => {
  const units = createServeSimVideoUnits({ nowMicros: () => 10 });
  units.push(avcc(), 100, 200);
  units.push(envelope(2, nal(0x65)), 100, 200);
  const delta = units.push(envelope(3, nal(0x41, 9)), 100, 200)!;
  expect(delta.keyframe).toBe(false);
  expect(delta.discontinuity).toBe(false);
  expect(delta.sequence).toBe(1);
  expect(delta.timestampUs).toBe(11);
  expect([...delta.bytes]).toEqual([...START, 0x41, 9]);
});

test("nothing is delivered before the description and a key frame", () => {
  const units = createServeSimVideoUnits();
  expect(units.push(envelope(3, nal(0x41)), 10, 10)).toBeNull();
  units.push(avcc(), 10, 10);
  expect(units.push(envelope(3, nal(0x41)), 10, 10)).toBeNull();
});

test("a size change waits for a new key frame and marks a discontinuity", () => {
  const units = createServeSimVideoUnits();
  units.push(avcc(), 100, 200);
  units.push(envelope(2, nal(0x65)), 100, 200);
  expect(units.push(envelope(3, nal(0x41)), 200, 100)).toBeNull();
  const key = units.push(envelope(2, nal(0x65)), 200, 100)!;
  expect(key.discontinuity).toBe(true);
});

test("malformed chunks are refused", () => {
  const units = createServeSimVideoUnits();
  units.push(avcc(), 10, 10);
  expect(() => units.push(Buffer.from([0, 0, 0, 9, 2, 1]), 10, 10)).toThrow(
    "NATIVE_FRAME_INVALID",
  );
  const bad = Buffer.alloc(4);
  bad.writeUInt32BE(50);
  expect(() => units.push(envelope(2, bad), 10, 10)).toThrow(
    "NATIVE_FRAME_INVALID",
  );
});
