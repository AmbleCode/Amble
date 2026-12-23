import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BindingGenerations } from "./input-ownership.js";
import {
  MAC_NAMED_KEYS,
  MAC_PHYSICAL_KEYS,
  MAC_SYMBOL_KEYS,
  canonicalMacKey,
} from "./input-macos.js";

/**
 * The macOS helper is Swift, which cannot be executed from this workspace. These
 * tests are the evidence available without a macOS build host: the ownership and
 * release rules the helper must obey, and the exact code tables the TypeScript
 * mirror and the Swift source must agree on. A macOS build and a real injected
 * session remain required before release.
 */

const swift = readFileSync(fileURLToPath(new URL("./input-macos.swift", import.meta.url)), "utf8");

/** `"KeyA": 0,` style entries, parsed out of the Swift tables. */
function swiftTable(name: string): Record<string, number> {
  const start = swift.indexOf(`let ${name}: [String: CGKeyCode] = [`);
  if (start < 0) throw new Error(`no Swift table ${name}`);
  const body = swift.slice(start, swift.indexOf("]\n", start));
  const entries: Record<string, number> = {};
  for (const line of body.split("\n")) {
    for (const match of line.matchAll(/"([A-Za-z0-9 ]+)":\s*(\d+)/g))
      entries[match[1]] = Number(match[2]);
  }
  return entries;
}

/** `".": 47,` style entries of the Swift character table, escapes included. */
function swiftCharacterTable(name: string): Record<string, number> {
  const start = swift.indexOf(`let ${name}: [Character: CGKeyCode] = [`);
  if (start < 0) throw new Error(`no Swift table ${name}`);
  const body = swift.slice(start, swift.indexOf("\n]\n", start));
  const entries: Record<string, number> = {};
  for (const match of body.matchAll(/"(\\.|[^"\\])":\s*(\d+)/g))
    entries[JSON.parse(`"${match[1]}"`) as string] = Number(match[2]);
  return entries;
}

/** Carbon `kVK_ANSI_*` / `kVK_ISO_Section`, with each key's US-layout characters. */
const PUNCTUATION = [
  ["Period", 47, ".", ">"],
  ["Slash", 44, "/", "?"],
  ["Comma", 43, ",", "<"],
  ["Semicolon", 41, ";", ":"],
  ["Quote", 39, "'", '"'],
  ["BracketLeft", 33, "[", "{"],
  ["BracketRight", 30, "]", "}"],
  ["Backslash", 42, "\\", "|"],
  ["Minus", 27, "-", "_"],
  ["Equal", 24, "=", "+"],
  ["Backquote", 50, "`", "~"],
] as const;
const SHIFTED_DIGITS = ")!@#$%^&*(";

describe("macOS punctuation", () => {
  it.each(PUNCTUATION)("places %s, by code and by either character", (code, vk, plain, shifted) => {
    expect(swiftTable("codes")[code]).toBe(vk);
    expect(MAC_PHYSICAL_KEYS[code]).toBe(vk);
    for (const key of [plain, shifted]) {
      expect(canonicalMacKey({ key, code })).toBe(`vk:${vk}`);
      // A key-name-only sender must hold the same key as a code sender.
      expect(canonicalMacKey({ key })).toBe(`vk:${vk}`);
    }
  });

  it("places the ISO section key", () => {
    expect(swiftTable("codes").IntlBackslash).toBe(10);
    expect(MAC_PHYSICAL_KEYS.IntlBackslash).toBe(10);
  });

  it("holds a shifted digit on its digit key", () => {
    for (const [digit, key] of [...SHIFTED_DIGITS].entries())
      expect(canonicalMacKey({ key })).toBe(canonicalMacKey({ key: String(digit) }));
  });

  it("mirrors the Swift character table, covering every printable US symbol", () => {
    expect(swiftCharacterTable("symbolKeys")).toEqual(MAC_SYMBOL_KEYS);
    const printable = Array.from({ length: 94 }, (_, index) => String.fromCharCode(33 + index));
    for (const key of printable) expect(canonicalMacKey({ key })).toMatch(/^vk:\d+$/);
  });

  it("types a character with no key instead of dropping or holding it", () => {
    // Virtual key 0 is "a", so holding such a character there would share its
    // owner entry. It goes out as one committed character on the press.
    expect(canonicalMacKey({ key: "é" })).toBe("unicode:é");
    expect(swift).toContain('if down && isPrintable(name) { text(["text": name]) }');
  });

  it("sends a character string only for a single character", () => {
    // A dead key reports "Dead" with a placed code; that word must not be typed.
    expect(swift).toContain("if name.count == 1 && keys[name] == nil &&");
  });
});

describe("macOS helper policy in the authored Swift", () => {
  it("serializes the focus-loss release with the stdin loop", () => {
    // The poller runs on its own queue, so state it touches must be locked.
    expect(swift).toContain("let stateLock = NSRecursiveLock()");
    expect(swift).toContain("func locked<T>(_ body: () -> T) -> T");
    expect(swift).toContain(
      "locked {\n    if current == observedFocus { return }\n    observedFocus = current\n    releaseAll()\n  }",
    );
    // Every command is one critical section, and EOF releases inside one too.
    // The guard check and the binding both run inside the one block the stdin loop opens.
    expect(swift).toMatch(
      /while let line = readLine\(\) \{[\s\S]*?\n  locked \{[\s\S]*?if kind == "bind-screen"/,
    );
    expect(swift).toContain("locked { releaseAll() }");
  });

  it("releases only on a focus change, never on every poll in a stable app", () => {
    // Comparing against the remembered observation, and updating it, is what
    // stops a key pressed in the new app from being released every 0.5s.
    expect(swift).toContain("var observedFocus = frontmostApplication()");
    expect(swift).toContain("if current == observedFocus { return }");
    expect(swift).toContain("observedFocus = current");
    expect(swift).not.toContain("initialFocus");
  });

  it("removes one owner with a set-typed argument, not a bare sequence", () => {
    // `Set.subtracting` takes a sequence of the element type; a bare String
    // would not compile.
    for (const match of swift.matchAll(/subtracting\(([^)]*)\)/g))
      expect(match[1]).toMatch(/^\[id\]$/);
  });

  it("only a bound session may inject", () => {
    expect(swift).toContain("guard !id.isEmpty, screens[id] != nil else { return }");
    expect(swift).toContain("guard !id.isEmpty, screens[id] != nil else { return }\n  text(value)");
  });

  it("releases a key or button only for its last owner", () => {
    // holdKey/holdButton return false for a multi-owner release, so the caller
    // posts no key-up.
    expect(swift).toContain("guard holdKey(keyCode, id: id, down: down) else { return }");
    expect(swift).toContain("else if up { post = holdButton(button, id: id, down: false) }");
    expect(swift).toContain("guard post else { return }");
    // releaseOwned subtracts one owner and only posts when none are left.
    expect(swift).toContain("heldKeys[code] = owners.subtracting([id])\n      continue");
    expect(swift).toContain("heldButtons[button] = owners.subtracting([id])\n      continue");
  });

  it("a drag comes from button ownership, never from a held key", () => {
    expect(swift).toContain("let owns = (heldButtons[button] ?? []).contains(id)");
    expect(swift).toContain("let dragging = !down && !up && owns");
    expect(swift).not.toContain("heldKeys.isEmpty ?");
  });

  it("a move is a drag only while this session holds that button", () => {
    expect(swift).toContain(
      "type = down ? .rightMouseDown : up ? .rightMouseUp : dragging ? .rightMouseDragged : .mouseMoved",
    );
    expect(swift).toContain(
      "type = down ? .otherMouseDown : up ? .otherMouseUp : dragging ? .otherMouseDragged : .mouseMoved",
    );
  });

  it("text posts paired key events and a Return only between runs", () => {
    expect(swift).toContain(
      "let up = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: false)",
    );
    expect(swift).toContain(
      "up.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)",
    );
    expect(swift).toContain("up.post(tap: .cghidEventTap)");
    // A Return belongs between two runs, never after the last one.
    expect(swift).toContain("if index + 1 < runs.count {\n      postKey(36, down: true)");
  });

  it("reads bounded text through scalar runs, so a surrogate pair stays whole", () => {
    expect(swift).toContain('raw.split(separator: "\\n", omittingEmptySubsequences: false)');
    expect(swift).toContain("var units = Array(run.utf16)");
    expect(swift).toContain("raw.utf16.count <= 256");
  });

  it("uses no top-level defer, which does not compile in a script", () => {
    // The only `defer` is inside `locked`, which is a function and is legal.
    expect(swift.match(/defer \{/g) ?? []).toHaveLength(1);
    expect(swift).toContain("defer { stateLock.unlock() }");
    expect(swift).toContain("focusWatch.cancel()");
  });
});

describe("macOS code tables", () => {
  it("the TypeScript mirror and the Swift tables agree", () => {
    const swiftCodes = swiftTable("codes");
    const swiftKeys = swiftTable("keys");
    expect(swiftCodes).toEqual(MAC_PHYSICAL_KEYS);
    for (const [name, code] of Object.entries(MAC_NAMED_KEYS)) expect(swiftKeys[name]).toBe(code);
  });

  it("a physical code and its key name resolve to the same Quartz key", () => {
    expect(canonicalMacKey({ key: "a" })).toBe(canonicalMacKey({ key: "a", code: "KeyA" }));
    expect(canonicalMacKey({ key: "7" })).toBe(canonicalMacKey({ key: "7", code: "Digit7" }));
    expect(canonicalMacKey({ key: " " })).toBe(canonicalMacKey({ key: "Space" }));
    // Unlike Windows, macOS has a distinct keypad Return, so the two must not
    // collapse into one held key.
    expect(canonicalMacKey({ key: "Enter" })).not.toBe(
      canonicalMacKey({ key: "Enter", code: "NumpadEnter" }),
    );
    expect(canonicalMacKey({ key: "Shift", code: "ShiftLeft" })).not.toBe(
      canonicalMacKey({ key: "Shift", code: "ShiftRight" }),
    );
  });

  it("keypad digits and keypad operators are different keys", () => {
    // Apple's kVK_ANSI_* values: the digits are 0x52-0x59 with 0x5B and 0x5C,
    // while the operators keep 0x41 (Decimal) and 0x43 (Multiply). They must not
    // be merged, or a held keypad digit would release with the operator.
    expect(MAC_PHYSICAL_KEYS.Numpad0).toBe(82);
    expect(MAC_PHYSICAL_KEYS.Numpad7).toBe(89);
    expect(MAC_PHYSICAL_KEYS.Numpad8).toBe(91);
    expect(MAC_PHYSICAL_KEYS.Numpad9).toBe(92);
    expect(MAC_NAMED_KEYS.NumpadDecimal).toBe(65);
    expect(MAC_NAMED_KEYS.NumpadMultiply).toBe(67);
    for (const digit of [
      "Numpad0",
      "Numpad1",
      "Numpad2",
      "Numpad3",
      "Numpad4",
      "Numpad5",
      "Numpad6",
      "Numpad7",
      "Numpad8",
      "Numpad9",
    ])
      for (const operator of [
        "NumpadAdd",
        "NumpadSubtract",
        "NumpadMultiply",
        "NumpadDivide",
        "NumpadDecimal",
      ])
        expect(MAC_PHYSICAL_KEYS[digit]).not.toBe(MAC_NAMED_KEYS[operator]);
    expect(canonicalMacKey({ key: "1", code: "Numpad1" })).not.toBe(
      canonicalMacKey({ key: "*", code: "NumpadMultiply" }),
    );
  });

  it("no position is invented where Apple defines none", () => {
    for (const unverified of ["IntlRo", "IntlYen", "Convert", "NonConvert"]) {
      expect(MAC_PHYSICAL_KEYS[unverified]).toBeUndefined();
      expect(MAC_NAMED_KEYS[unverified]).toBeUndefined();
      expect(swift).not.toContain(`"${unverified}"`);
    }
  });
});

describe("sink teardown ordering", () => {
  it("retiring twice, or after a clear, never hands a token back", () => {
    const generations = new BindingGenerations();
    const first = generations.start("s1");
    generations.retire("s1");
    generations.retire("s1");
    expect(generations.isCurrent("s1", first)).toBe(false);
    // A close clears the fences but must not rewind the counter, or the next
    // start would reuse token 1 and an older pending start would look current.
    generations.clear();
    const afterClose = generations.start("s1");
    expect(afterClose).not.toBe(first);
    expect(generations.isCurrent("s1", first)).toBe(false);
    expect(generations.isCurrent("s1", afterClose)).toBe(true);
    generations.clear();
    expect(generations.isCurrent("s1", afterClose)).toBe(false);
    expect(generations.start("s2")).toBeGreaterThan(afterClose);
  });
});

describe("macOS mouse click state and drag button resolution", () => {
  it("stamps presses, releases and drags with a click count, so a double click is one", () => {
    expect(swift).toContain(
      "func clickState(_ button: String, _ point: CGPoint, down: Bool) -> Int64",
    );
    expect(swift).toContain('"com.apple.mouse.doubleClickThreshold"');
    expect(swift).toContain("if down || up || dragging {");
    // The pointer path, the relative path and the owned-release path each carry it.
    expect(swift.match(/setIntegerValueField\(\.mouseEventClickState/g)).toHaveLength(3);
  });

  it("a move without a button drags with the button this session holds", () => {
    expect(swift).toContain(
      'let held = ["left", "right", "middle"].first { (heldButtons[$0] ?? []).contains(id) }',
    );
    expect(swift).toContain('let button = string(value["button"]) ?? held ?? "left"');
  });
});

describe("macOS relative mouse in the authored Swift", () => {
  it("moves from the current pointer, bounded to the session's screen", () => {
    expect(swift).toContain("func mouseRelative(_ value: [String: Any])");
    expect(swift).toContain("dx >= -2048, dx <= 2048, dy >= -2048, dy <= 2048");
    expect(swift).toContain("CGEvent(source: nil)?.location");
    expect(swift).toContain("min(max(current.x + dx, rect.x), rect.x + rect.width - 1)");
    expect(swift).toContain("min(max(current.y + dy, rect.y), rect.y + rect.height - 1)");
  });

  it("an unbound session reaches nothing, and the delta fields are filled", () => {
    expect(swift).toMatch(
      /func mouseRelative[\s\S]*?guard let id = string\(value\["sessionId"\]\), let rect = screens\[id\]/,
    );
    expect(swift).toContain("event.setIntegerValueField(.mouseEventDeltaX, value: Int64(dx))");
    expect(swift).toContain("event.setIntegerValueField(.mouseEventDeltaY, value: Int64(dy))");
  });

  it("shares the button ownership and drag rules of the absolute mouse", () => {
    const body = swift.slice(
      swift.indexOf("func mouseRelative"),
      swift.indexOf("func textForBoundSession"),
    );
    expect(body).toContain("post = holdButton(button, id: id, down: true)");
    expect(body).toContain("post = holdButton(button, id: id, down: false)");
    expect(body).toContain("let dragging = !down && !up && owns");
    expect(swift).toContain('else if kind == "mouse-relative" { mouseRelative(value) }');
  });
});
