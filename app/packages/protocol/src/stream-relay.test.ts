import { expect, test } from "vitest";
import {
  StreamRelayAdmissionSchema,
  StreamRelayDenialSchema,
  StreamRelayLeaseSchema,
  StreamRelaySignalMessageSchema,
  StreamRelaySignalRequestSchema,
} from "./stream-relay.js";
import { StreamDenialCodeSchema } from "./remote-desktop.js";

test("accepts a minimal open request with opaque source and explicit grant", () => {
  const parsed = StreamRelayAdmissionSchema.parse({
    type: "amble.stream.open",
    credential: "device-credential",
    sourceId: "unity-my-game",
    grant: "view",
  });
  expect(parsed.type).toBe("amble.stream.open");
});

test("relay denials reuse the Phase A denial codes unchanged", () => {
  for (const code of ["STREAM_ACCESS_DENIED", "STREAM_INPUT_DENIED", "STREAM_REVOKED"] as const) {
    const denial = StreamRelayDenialSchema.parse({ type: "amble.stream.denied", code });
    expect(StreamDenialCodeSchema.parse(denial.code)).toBe(code);
  }
});

test("lease carries an opaque token with an optional grant hint", () => {
  const lease = StreamRelayLeaseSchema.parse({
    token: "opaque-token",
    expiresAt: 123456,
    grant: "view",
  });
  expect(lease.token).toBe("opaque-token");
  // Optional grant keeps old relay readers parsing: absence still parses.
  expect(
    StreamRelayLeaseSchema.parse({ token: "opaque-token", expiresAt: 1 }).grant,
  ).toBeUndefined();
});

test("rejects unknown relay message types without affecting preview messages", () => {
  expect(() => StreamRelayAdmissionSchema.parse({ type: "amble.preview.open" })).toThrow();
  expect(() => StreamRelayAdmissionSchema.parse({ type: "amble.stream.unknown" })).toThrow();
});

test("signal frames carry credential, token, and a bounded signal", () => {
  const frame = {
    type: "amble.stream.signal",
    credential: "device-credential",
    token: "lease-token",
    signal: {
      kind: "candidate",
      candidate: "candidate:1 1 udp 2122260223 192.0.2.1 5000 typ host",
      sdpMid: "0",
      sdpMLineIndex: 0,
    },
  } as const;
  expect(StreamRelayAdmissionSchema.parse(frame)).toEqual(frame);
  expect(StreamRelaySignalRequestSchema.safeParse({ ...frame, extra: true }).success).toBe(false);
  expect(
    StreamRelaySignalRequestSchema.safeParse({
      ...frame,
      signal: { kind: "candidate", candidate: "" },
    }).success,
  ).toBe(false);
});

test("outbound relay signals carry no credentials", () => {
  const signal = { kind: "offer", sdp: "v=0" } as const;
  expect(StreamRelaySignalMessageSchema.parse({ type: "amble.stream.signal", signal })).toEqual({
    type: "amble.stream.signal",
    signal,
  });
  expect(
    StreamRelaySignalMessageSchema.safeParse({
      type: "amble.stream.signal",
      credential: "x",
      token: "y",
      signal,
    }).success,
  ).toBe(false);
});
