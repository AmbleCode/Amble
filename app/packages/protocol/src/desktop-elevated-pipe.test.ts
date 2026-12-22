import { describe, expect, test } from "vitest";
import {
  ELEVATED_FRAME_TYPE,
  ELEVATED_PIPE_MAX_FRAME,
  ElevatedPipeDecoder,
  ElevatedPipeError,
  decodeElevatedPipeFrame,
  elevatedProbeFrame,
  encodeElevatedPipeFrame,
  encodeRawElevatedPipeFrame,
  type ElevatedPipeFrame,
} from "./desktop-elevated-pipe.js";

const bytes = (length: number, fill: number) => new Uint8Array(length).fill(fill);
const point = (fill: number) => {
  const value = bytes(65, fill);
  value[0] = 4;
  return value;
};

const samples: ElevatedPipeFrame[] = [
  { type: "hello-device", deviceKey: point(1), deviceEphemeral: point(2) },
  {
    type: "hello-service",
    serviceKey: point(3),
    serviceEphemeral: point(4),
    challenge: bytes(32, 5),
    serviceSignature: bytes(64, 6),
  },
  { type: "device-proof", deviceSignature: bytes(64, 7) },
  { type: "ready", level: "administrator-windows" },
  { type: "ready", level: "security-prompts", capabilities: ["secure-attention"] },
  { type: "refused", code: "busy" },
  { type: "sealed-input", counter: 0x1_0000_0002, sealed: bytes(40, 9) },
  { type: "enroll-pending", serviceKey: point(3) },
];

const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof ElevatedPipeError ? error.code : "other";
  }
  return "none";
};

describe("elevated pipe codec", () => {
  test.each(samples)("round-trips $type", (frame) => {
    expect(decodeElevatedPipeFrame(encodeElevatedPipeFrame(frame))).toEqual(frame);
  });

  test("uses the documented layout", () => {
    const bytesOut = encodeElevatedPipeFrame({ type: "ready", level: "security-prompts" });
    expect([...bytesOut]).toEqual([2, 0, 0, 0, 4, 1]);
    const refused = encodeElevatedPipeFrame({ type: "refused", code: "unknown-device" });
    expect([...refused]).toEqual([2, 0, 0, 0, 5, 1]);
    const sealed = encodeElevatedPipeFrame({
      type: "sealed-input",
      counter: 258,
      sealed: bytes(17, 0),
    });
    expect(Array.from(sealed.slice(0, 5 + 8))).toEqual([26, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 1, 2]);
  });

  test("enroll-pending carries exactly one service key point and nothing else", () => {
    const frame = encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: point(3) });
    expect(Array.from(frame.slice(0, 5))).toEqual([66, 0, 0, 0, 7]);
    expect(frame.length).toBe(4 + 66);
    for (const size of [0, 1, 64, 66, 130])
      expect(
        code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(7, bytes(size, 4)))),
      ).toBe("malformed");
    // Not a point: the first byte must be 4.
    expect(code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(7, bytes(65, 3))))).toBe(
      "malformed",
    );
    expect(() =>
      encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: bytes(65, 3) }),
    ).toThrow();
    expect(() =>
      encodeElevatedPipeFrame({ type: "enroll-pending", serviceKey: bytes(64, 4) }),
    ).toThrow();
  });

  test("a sealed frame needs at least one plaintext byte, as the native service requires", () => {
    // counter 8 + tag 16 = 24 is an empty plaintext: the service refuses it, so TS never builds or accepts it.
    expect(
      code(() =>
        encodeElevatedPipeFrame({ type: "sealed-input", counter: 1, sealed: bytes(16, 1) }),
      ),
    ).toBe("malformed");
    const raw = new Uint8Array(24);
    raw[7] = 1;
    expect(code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(6, raw)))).toBe(
      "malformed",
    );
    const smallest = new Uint8Array(25);
    smallest[7] = 1;
    expect(decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(6, smallest))).toMatchObject({
      type: "sealed-input",
      counter: 1,
    });
  });

  test("the capabilities byte is sent only when something is granted", () => {
    expect([
      ...encodeElevatedPipeFrame({
        type: "ready",
        level: "security-prompts",
        capabilities: ["secure-attention"],
      }),
    ]).toEqual([3, 0, 0, 0, 4, 1, 1]);
    // Empty and absent look the same, so a service without the capability is unchanged.
    expect([
      ...encodeElevatedPipeFrame({ type: "ready", level: "security-prompts", capabilities: [] }),
    ]).toEqual([2, 0, 0, 0, 4, 1]);
    // A capability never rides on standard.
    expect([
      ...encodeElevatedPipeFrame({
        type: "ready",
        level: "standard",
        capabilities: ["secure-attention"],
      }),
    ]).toEqual([2, 0, 0, 0, 4, 0]);
  });

  test("rejects a capabilities byte that is zero, unknown or on standard", () => {
    for (const payload of [
      [1, 0],
      [1, 2],
      [1, 0x80],
      [0, 1],
      [1, 1, 1],
    ])
      expect(
        code(() =>
          decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(4, Uint8Array.from(payload))),
        ),
      ).toBe(payload.length === 3 ? "oversize" : "malformed");
  });

  test("maps level and refusal bytes exactly", () => {
    for (const [byte, level] of [
      [0, "standard"],
      [1, "security-prompts"],
      [2, "administrator-windows"],
      [3, "administrator-approval"],
    ] as const)
      expect(decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(4, Uint8Array.of(byte)))).toEqual({
        type: "ready",
        level,
      });
    expect(
      code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(4, Uint8Array.of(4)))),
    ).toBe("malformed");
    expect(
      code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(5, Uint8Array.of(0)))),
    ).toBe("malformed");
    expect(
      code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(5, Uint8Array.of(6)))),
    ).toBe("malformed");
  });

  test("rejects oversize before reading a payload", () => {
    const header = new Uint8Array(5);
    new DataView(header.buffer).setUint32(0, ELEVATED_PIPE_MAX_FRAME + 1, true);
    header[4] = 6;
    const decoder = new ElevatedPipeDecoder();
    expect(code(() => decoder.push(header))).toBe("oversize");
    const huge = new Uint8Array(5);
    new DataView(huge.buffer).setUint32(0, 0xffff_ffff, true);
    expect(code(() => new ElevatedPipeDecoder().push(huge))).toBe("oversize");
    expect(code(() => encodeRawElevatedPipeFrame(6, new Uint8Array(ELEVATED_PIPE_MAX_FRAME)))).toBe(
      "oversize",
    );
  });

  test("rejects empty, unknown and wrong-size frames", () => {
    expect(code(() => new ElevatedPipeDecoder().push(new Uint8Array(5)))).toBe("empty");
    for (const type of [0, 8, 255])
      expect(code(() => new ElevatedPipeDecoder().push(Uint8Array.of(1, 0, 0, 0, type)))).toBe(
        "unknown-type",
      );
    expect(code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(3, bytes(63, 1))))).toBe(
      "malformed",
    );
    expect(code(() => decodeElevatedPipeFrame(elevatedProbeFrame()))).toBe("malformed");
    expect(
      code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(6, bytes(8 + 15, 1)))),
    ).toBe("malformed");
    expect(
      code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(6, bytes(8 + 4096 + 17, 1)))),
    ).toBe("malformed");
  });

  test("rejects counter zero and counters above 2^53-1", () => {
    const zero = encodeRawElevatedPipeFrame(6, new Uint8Array(8 + 16));
    expect(code(() => decodeElevatedPipeFrame(zero))).toBe("malformed");
    const big = new Uint8Array(8 + 16);
    big[0] = 0x20;
    expect(code(() => decodeElevatedPipeFrame(encodeRawElevatedPipeFrame(6, big)))).toBe(
      "malformed",
    );
    expect(
      code(() =>
        encodeElevatedPipeFrame({ type: "sealed-input", counter: 0, sealed: bytes(16, 0) }),
      ),
    ).toBe("malformed");
  });

  test("rejects truncated and trailing bytes for a whole frame", () => {
    const whole = encodeElevatedPipeFrame(samples[2]!);
    expect(code(() => decodeElevatedPipeFrame(whole.slice(0, whole.length - 1)))).toBe("malformed");
    const extra = new Uint8Array(whole.length + 1);
    extra.set(whole);
    expect(code(() => decodeElevatedPipeFrame(extra))).toBe("malformed");
  });

  test("the stream decoder handles split and joined chunks", () => {
    const all = samples.flatMap((frame) => [...encodeElevatedPipeFrame(frame)]);
    const decoder = new ElevatedPipeDecoder();
    const seen: ElevatedPipeFrame[] = [];
    for (const byte of all) seen.push(...decoder.push(Uint8Array.of(byte)));
    expect(seen).toEqual(samples);
    expect(new ElevatedPipeDecoder().push(Uint8Array.from(all))).toEqual(samples);
  });

  test("a failed decoder stays failed", () => {
    const decoder = new ElevatedPipeDecoder();
    expect(code(() => decoder.push(Uint8Array.of(1, 0, 0, 0, 99)))).toBe("unknown-type");
    expect(code(() => decoder.push(encodeElevatedPipeFrame(samples[3]!)))).toBe("malformed");
  });

  test("encoders refuse wrong-sized fields", () => {
    expect(
      code(() =>
        encodeElevatedPipeFrame({
          type: "hello-device",
          deviceKey: bytes(64, 4),
          deviceEphemeral: point(2),
        }),
      ),
    ).toBe("malformed");
  });

  test("the probe is a keyless hello-device", () => {
    expect([...elevatedProbeFrame()]).toEqual([1, 0, 0, 0, ELEVATED_FRAME_TYPE.helloDevice]);
  });
});
