import { describe, expect, test } from "vitest";
import {
  ELEVATED_CHANNEL_MAX_FRAME_BYTES,
  ELEVATED_CHANNEL_MAX_FRAME_CHARS,
  decodeElevatedBase64,
  elevatedFrameMessage,
  encodeElevatedBase64,
  encodeElevatedMessage,
  parseElevatedHostMessage,
  parseElevatedViewerMessage,
} from "./desktop-elevated-channel.js";
import { ELEVATED_PIPE_MAX_FRAME } from "./desktop-elevated-pipe.js";
import {
  DIRECT_INPUT_MAX_MESSAGE_LENGTH,
  StreamInputEventSchema,
  parseInputProtectedNotice,
} from "./remote-desktop.js";

describe("elevated channel base64", () => {
  test("round trips every length and matches Node's own encoder", () => {
    for (let length = 0; length < 40; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 255);
      const text = encodeElevatedBase64(bytes);
      expect(text).toBe(Buffer.from(bytes).toString("base64"));
      if (length > 0) expect(decodeElevatedBase64(text)).toEqual(bytes);
    }
  });

  test("rejects padding errors, stray characters, whitespace and non canonical text", () => {
    for (const bad of [
      "",
      "A",
      "AAA",
      "AA=A",
      "AA==AA==",
      "AA A",
      "AB==",
      "A===",
      "%%%%",
      "AAAA\n",
    ])
      expect(decodeElevatedBase64(bad)).toBeNull();
  });

  test("rejects text longer than the largest frame", () => {
    const longest = new Uint8Array(ELEVATED_CHANNEL_MAX_FRAME_BYTES);
    expect(decodeElevatedBase64(encodeElevatedBase64(longest))).not.toBeNull();
    expect(decodeElevatedBase64("A".repeat(ELEVATED_CHANNEL_MAX_FRAME_CHARS + 4))).toBeNull();
  });

  test("the largest message stays under the direct channel limit", () => {
    const message = encodeElevatedMessage(
      elevatedFrameMessage(new Uint8Array(ELEVATED_CHANNEL_MAX_FRAME_BYTES)),
    );
    expect(message.length).toBeLessThanOrEqual(DIRECT_INPUT_MAX_MESSAGE_LENGTH);
    expect(ELEVATED_CHANNEL_MAX_FRAME_BYTES).toBeLessThan(ELEVATED_PIPE_MAX_FRAME);
  });
});

describe("elevated channel messages", () => {
  const frame = elevatedFrameMessage(Uint8Array.of(1, 2, 3, 4, 5));

  test("viewer messages parse and host messages do not", () => {
    expect(parseElevatedViewerMessage(encodeElevatedMessage({ type: "elevated-open" }))).toEqual({
      type: "elevated-open",
    });
    expect(parseElevatedViewerMessage(encodeElevatedMessage(frame))).toEqual(frame);
    expect(parseElevatedViewerMessage(encodeElevatedMessage({ type: "elevated-close" }))).toEqual({
      type: "elevated-close",
    });
    expect(
      parseElevatedViewerMessage(
        encodeElevatedMessage({ type: "elevated-open-result", status: "opened" }),
      ),
    ).toBeNull();
  });

  test("host messages parse and viewer-only messages do not", () => {
    expect(
      parseElevatedHostMessage(
        encodeElevatedMessage({ type: "elevated-open-result", status: "unavailable" }),
      ),
    ).toEqual({ type: "elevated-open-result", status: "unavailable" });
    expect(
      parseElevatedHostMessage(encodeElevatedMessage({ type: "elevated-end", reason: "revoked" })),
    ).toEqual({ type: "elevated-end", reason: "revoked" });
    expect(parseElevatedHostMessage(encodeElevatedMessage({ type: "elevated-open" }))).toBeNull();
    expect(
      parseElevatedHostMessage(encodeElevatedMessage({ type: "elevated-end", reason: "pending" })),
    ).toEqual({ type: "elevated-end", reason: "pending" });
  });

  test("unknown fields, values, types and oversize input are dropped", () => {
    const cases = [
      '{"type":"elevated-open","extra":1}',
      '{"type":"elevated-frame"}',
      '{"type":"elevated-frame","frame":5}',
      '{"type":"elevated-nope"}',
      "not json",
      `{"type":"elevated-frame","frame":"${"A".repeat(ELEVATED_CHANNEL_MAX_FRAME_CHARS + 4)}"}`,
      " " + encodeElevatedMessage({ type: "elevated-open" }),
    ];
    for (const text of cases) {
      expect(parseElevatedViewerMessage(text)).toBeNull();
      expect(parseElevatedHostMessage(text)).toBeNull();
    }
    expect(parseElevatedViewerMessage(undefined)).toBeNull();
    expect(parseElevatedViewerMessage({ type: "elevated-open" })).toBeNull();
    expect(parseElevatedHostMessage('{"type":"elevated-end","reason":"because"}')).toBeNull();
  });

  test("backward compatibility: existing parsers ignore every elevated message", () => {
    const all = [
      encodeElevatedMessage({ type: "elevated-open" }),
      encodeElevatedMessage(frame),
      encodeElevatedMessage({ type: "elevated-close" }),
      encodeElevatedMessage({ type: "elevated-open-result", status: "opened" }),
      encodeElevatedMessage({ type: "elevated-end", reason: "closed" }),
    ];
    for (const text of all) {
      // An old host reads the channel with the input schema; an old viewer with the notice parser.
      expect(StreamInputEventSchema.safeParse(JSON.parse(text)).success).toBe(false);
      expect(parseInputProtectedNotice(text)).toBeNull();
    }
  });
});
