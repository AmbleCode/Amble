import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { EARLIER_MESSAGE_TYPES, fromAmbleWire, toAmbleWire } from "./amble-wire-names.js";

describe("Amble wire names", () => {
  test("covers every message type literal that carries an earlier name", () => {
    const root = new URL("./", import.meta.url);
    const literals = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts") && !file.includes(".test."))
      .flatMap((file) =>
        readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8").matchAll(
          /z\.literal\("((?:lyre\.|paseo_|create_paseo_)[^"]+)"\)/g,
        ),
      )
      .flatMap((matches) => [...matches].map((match) => match[1]!));
    expect([...new Set(literals)].sort()).toEqual([...EARLIER_MESSAGE_TYPES].sort());
  });

  test.each([...EARLIER_MESSAGE_TYPES])("%s goes out as Amble and comes back", (type) => {
    const message = { type: "session", message: { type, requestId: "1" } };
    const sent = toAmbleWire(message);
    expect(sent.message.type).not.toMatch(/lyre|paseo/);
    expect(fromAmbleWire(sent)).toEqual(message);
  });

  test("leaves everything else, including an older peer's messages, as it was", () => {
    const message = { type: "session", message: { type: "ping", text: "lyre.stream.open" } };
    expect(toAmbleWire(message)).toBe(message);
    expect(fromAmbleWire(message)).toBe(message);
  });
});
