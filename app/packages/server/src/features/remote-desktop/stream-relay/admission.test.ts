import { expect, test } from "vitest";
import { isStreamRelayFrame } from "./host.js";

test("claims only the relay envelope's own frames", () => {
  expect(
    isStreamRelayFrame(
      JSON.stringify({
        type: "amble.stream.open",
        credential: "paired",
        sourceId: "unity-my-game",
        grant: "view",
      }),
    ),
  ).toBe(true);
  expect(
    isStreamRelayFrame(
      JSON.stringify({
        type: "amble.stream.signal",
        credential: "paired",
        token: "lease",
        signal: { kind: "answer", sdp: "v=0" },
      }),
    ),
  ).toBe(true);
  // An unknown `amble.stream.*` type is still claimed so the relay door answers
  // with its own denial instead of the preview host's generic one.
  expect(isStreamRelayFrame(JSON.stringify({ type: "amble.stream.unknown" }))).toBe(true);
});

test("leaves preview and malformed frames with preview admission", () => {
  expect(isStreamRelayFrame(JSON.stringify({ type: "amble.preview.open", credential: "x" }))).toBe(
    false,
  );
  expect(isStreamRelayFrame(JSON.stringify({ type: "amble.identity.challenge" }))).toBe(false);
  expect(isStreamRelayFrame(JSON.stringify({ type: 7 }))).toBe(false);
  expect(isStreamRelayFrame(JSON.stringify({ credential: "x" }))).toBe(false);
  expect(isStreamRelayFrame("not json")).toBe(false);
  expect(isStreamRelayFrame(undefined)).toBe(false);
  // Oversized first frames are preview admission's denial, not a relay claim.
  expect(isStreamRelayFrame("x".repeat(8193))).toBe(false);
});
