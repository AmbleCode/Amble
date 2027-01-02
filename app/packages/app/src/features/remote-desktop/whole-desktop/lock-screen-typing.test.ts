import { describe, expect, test } from "vitest";
import { lockScreenPoint, lockScreenTyping } from "./lock-screen-typing";

const backspace = [
  { kind: "key", key: "Backspace", code: "Backspace", down: true },
  { kind: "key", key: "Backspace", code: "Backspace", down: false },
];

describe("phone lock screen typing", () => {
  test("sends only what was added", () => {
    expect(lockScreenTyping("ab", "abc")).toEqual([{ kind: "text", text: "c" }]);
    expect(lockScreenTyping("ab", "ab")).toEqual([]);
  });

  test("turns removed characters into Backspace, one for each whole character", () => {
    expect(lockScreenTyping("ab", "a")).toEqual(backspace);
    expect(lockScreenTyping("a😀", "a")).toEqual(backspace);
    expect(lockScreenTyping("ab", "ac")).toEqual([...backspace, { kind: "text", text: "c" }]);
  });

  test("maps a touch onto the picture inside its letterbox", () => {
    const view = { width: 400, height: 800 };
    const picture = { width: 1600, height: 900 };
    expect(lockScreenPoint({ x: 200, y: 400 }, view, picture)).toEqual({ x: 8192, y: 8192 });
    expect(lockScreenPoint({ x: 200, y: 100 }, view, picture)).toBeNull();
  });
});
