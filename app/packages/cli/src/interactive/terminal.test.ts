import { PassThrough } from "node:stream";
import type { ReadStream, WriteStream } from "node:tty";
import { describe, expect, it, vi } from "vitest";
import { Terminal } from "./terminal.js";
import { compactPath, displayWidth, fitText, terminalText, wrapLines } from "./presentation.js";

function fixture(columns = 80, rows = 24) {
  const input = new PassThrough() as unknown as ReadStream;
  const output = new PassThrough() as unknown as WriteStream;
  Object.assign(input, {
    isRaw: false,
    setRawMode: vi.fn((raw: boolean) => {
      input.isRaw = raw;
      return input;
    }),
  });
  Object.assign(output, { columns, rows });
  let frame = "";
  output.on("data", (chunk: Buffer) => {
    frame += chunk.toString();
  });
  const terminal = new Terminal(input, output, false);
  const key = (name: string, extra = {}) => input.emit("keypress", "", { name, ...extra });
  const type = (text: string) => {
    for (const char of text) input.emit("keypress", char, {});
  };
  return {
    input,
    output,
    terminal,
    key,
    type,
    frame: () => frame,
    resetFrame: () => {
      frame = "";
    },
  };
}

describe("terminal input and lifecycle", () => {
  it("keeps the input cursor and newest wide characters visible at compact width", async () => {
    const f = fixture(20, 12);
    try {
      const result = f.terminal.read();
      f.type("日本語日本語日本語日本語終");
      f.resetFrame();
      f.terminal.show({ title: "Home", context: "Project", status: "Ready", lines: [] });
      expect(f.frame()).toContain("終");
      expect(f.frame()).toContain("\x1b[10;19H");
      f.key("return");
      expect(await result).toBe("日本語日本語日本語日本語終");
    } finally {
      f.terminal.close();
    }
  });
  it("keeps a draft and cursor while live output redraws", async () => {
    const f = fixture();
    try {
      const result = f.terminal.read();
      f.type("hello");
      f.key("left");
      f.key("left");
      f.terminal.show({
        title: "Conversation",
        context: "Project",
        status: "running",
        lines: ["New output"],
        followTail: true,
      });
      f.type("X");
      f.key("return");
      expect(await result).toBe("helXlo");
    } finally {
      f.terminal.close();
    }
  });

  it("pastes multiple lines without submitting until the person presses Enter", async () => {
    const f = fixture();
    try {
      const received = vi.fn();
      const result = f.terminal.read().then((value) => {
        received(value);
        return value;
      });
      f.input.emit("keypress", "", { sequence: "\x1b[200~" });
      f.type("first");
      f.key("return");
      f.type("second");
      f.input.emit("keypress", "", { sequence: "\x1b[201~" });
      await Promise.resolve();
      expect(received).not.toHaveBeenCalled();
      f.key("return");
      expect(await result).toBe("first\nsecond");
    } finally {
      f.terminal.close();
    }
  });

  it("preserves the draft when Escape requests stopping a turn", async () => {
    const f = fixture();
    try {
      const stop = f.terminal.read();
      f.type("unfinished");
      f.key("escape");
      expect(await stop).toBe("/stop");
      const next = f.terminal.read();
      f.key("return");
      expect(await next).toBe("unfinished");
    } finally {
      f.terminal.close();
    }
  });

  it("handles real bracketed paste bytes, normalizes CRLF, and preserves tabs", async () => {
    const f = fixture();
    try {
      const result = f.terminal.read();
      (f.input as unknown as PassThrough).write("\x1b[200~first\r\n\tsecond\x1b[201~");
      f.key("return");
      expect(await result).toBe("first\n\tsecond");
    } finally {
      f.terminal.close();
    }
  });

  it("treats a raw Ctrl+J byte as a new line and a carriage return as submit", async () => {
    const f = fixture();
    try {
      const received = vi.fn();
      const result = f.terminal.read().then((value) => {
        received(value);
        return value;
      });
      (f.input as unknown as PassThrough).write("first\nsecond");
      await Promise.resolve();
      expect(received).not.toHaveBeenCalled();
      (f.input as unknown as PassThrough).write("\r");
      expect(await result).toBe("first\nsecond");
    } finally {
      f.terminal.close();
    }
  });

  it("does not accept a picker decision from a pasted newline", async () => {
    const f = fixture();
    try {
      const accepted = vi.fn();
      const choice = f.terminal
        .choose("Permission", [{ value: "allow", label: "Allow" }])
        .then((value) => {
          accepted(value);
          return value;
        });
      (f.input as unknown as PassThrough).write("\x1b[200~\r\x1b[201~");
      await Promise.resolve();
      expect(accepted).not.toHaveBeenCalled();
      f.key("escape");
      expect(await choice).toBeNull();
    } finally {
      f.terminal.close();
    }
  });

  it("recalls prompt history and returns to the current draft", async () => {
    const f = fixture();
    try {
      const first = f.terminal.read();
      f.type("old prompt");
      f.key("return");
      await first;
      const second = f.terminal.read();
      f.type("new draft");
      f.key("up");
      f.key("down");
      f.key("return");
      expect(await second).toBe("new draft");
    } finally {
      f.terminal.close();
    }
  });

  it("searches choices, navigates them, and cancels without choosing", async () => {
    const f = fixture();
    try {
      const choice = f.terminal.choose("Sessions", [
        { value: "one", label: "Fix API" },
        { value: "two", label: "Fix UI" },
      ]);
      f.type("fix");
      f.key("down");
      f.key("return");
      expect(await choice).toBe("two");
      const cancel = f.terminal.choose("Permission", [{ value: "allow", label: "Allow" }]);
      f.key("escape");
      expect(await cancel).toBeNull();
    } finally {
      f.terminal.close();
    }
  });

  it("completes slash actions and clears input before Ctrl+C exits", async () => {
    const f = fixture();
    try {
      const first = f.terminal.read();
      f.type("/proj");
      f.key("tab");
      f.key("return");
      expect(await first).toBe("/projects");
      const next = f.terminal.read();
      f.type("draft");
      f.key("c", { ctrl: true });
      f.type("kept");
      f.key("return");
      expect(await next).toBe("kept");
      const exit = f.terminal.read();
      f.key("c", { ctrl: true });
      expect(await exit).toBeNull();
    } finally {
      f.terminal.close();
    }
  });

  it("restores raw mode, listeners, alternate screen, and pending input on close", async () => {
    const before = process.listenerCount("SIGTERM");
    const f = fixture();
    const result = f.terminal.read();
    f.terminal.close();
    f.terminal.close();
    expect(await result).toBeNull();
    expect(f.input.isRaw).toBe(false);
    expect(f.input.listenerCount("keypress")).toBe(0);
    expect(f.input.listenerCount("data")).toBe(0);
    expect(f.output.listenerCount("resize")).toBe(0);
    expect(process.listenerCount("SIGTERM")).toBe(before);
    expect(f.frame()).toContain("\x1b[?2004l\x1b[?1049l");
  });

  it("keeps navigation at the top and lets PageDown reveal long content at compact width", async () => {
    const f = fixture(36, 12);
    try {
      f.resetFrame();
      f.terminal.show({
        title: "Help",
        context: "A long project name",
        status: "Ready",
        lines: [
          "Recent conversations   /sessions",
          ...Array.from({ length: 25 }, (_, i) => `row ${i}`),
        ],
        emphasis: ["Recent conversations   /sessions"],
      });
      expect(f.frame()).toContain("Recent conversations   /sessions");
      expect(f.frame()).toContain("row 0");
      expect(f.frame()).not.toContain("row 24");
      const result = f.terminal.read();
      f.resetFrame();
      f.key("pagedown");
      expect(f.frame()).toContain("row 10");
      f.key("d", { ctrl: true });
      await result;
    } finally {
      f.terminal.close();
    }
  });
});

describe("terminal text", () => {
  it("shortens metadata at grapheme boundaries without letting host text inject controls", () => {
    expect(fitText("日本語abc", 5)).toBe("日本…");
    expect(fitText("e\u0301xyz", 3)).toBe("e\u0301x…");
    expect(fitText("\x1b]52;c;secret\x07plain", 4)).toBe("pla…");
    expect(compactPath("C:\\Work\\clients\\alpha")).toBe("…\\clients\\alpha");
    expect(compactPath("/source/team/alpha")).toBe("…/team/alpha");
  });
  it("removes escape commands and preserves readable text", () => {
    expect(terminalText("\x1b]52;c;credential\x07\x1b[31mHello\x1b[0m\x00")).toBe("Hello");
  });
  it("wraps wide characters and combining accents without splitting graphemes", () => {
    expect(wrapLines(["日本語abc"], 4)).toEqual(["日本", "語ab", "c"]);
    expect(wrapLines(["e\u0301xy"], 2)).toEqual(["e\u0301x", "y"]);
    expect(displayWidth("日本")).toBe(4);
  });
});

describe("terminal navigation presentation", () => {
  it("opens slash suggestions while typing and only dispatches after Enter", async () => {
    const f = fixture();
    try {
      const accepted = vi.fn();
      const read = f.terminal.read().then((value) => {
        accepted(value);
        return value;
      });
      f.type("/");
      expect(f.frame()).toContain("/sessions");
      expect(f.frame()).toContain("/permissions");
      await Promise.resolve();
      expect(accepted).not.toHaveBeenCalled();
      f.key("down");
      f.key("return");
      expect(await read).toBe("/back");
      const next = f.terminal.read();
      f.type("/proj");
      f.key("escape");
      f.key("return");
      expect(await next).toBe("/proj");
    } finally {
      f.terminal.close();
    }
  });

  it("shows slash names and preserves searchable labels and cancellation", async () => {
    const f = fixture(90, 24);
    try {
      const choice = f.terminal.choose("Actions", [
        { value: "/home", label: "Home", hint: "Projects and conversations" },
        { value: "/projects", label: "Switch project", hint: "Choose a folder" },
      ]);
      expect(f.frame()).toContain("/home");
      expect(f.frame()).toContain("/projects");
      f.type("folder");
      f.resetFrame();
      f.terminal.show({ title: "Home", context: "Project", status: "Connected", lines: [] });
      expect(f.frame()).toContain("1 of 2");
      expect(f.frame()).toContain("Switch project");
      expect(f.frame()).not.toContain("/home");
      f.key("escape");
      expect(await choice).toBeNull();
    } finally {
      f.terminal.close();
    }
  });

  it("keeps a tiny picker usable and makes every permission detail reachable without changing Deny", async () => {
    const f = fixture(36, 12);
    try {
      const choice = f.terminal.choose(
        "Permission",
        [
          { value: "deny", label: "Deny this request" },
          { value: "allow", label: "Allow once" },
        ],
        Array.from({ length: 8 }, (_, i) => `detail ${i}`),
      );
      const seen = new Set<string>();
      for (let page = 0; page < 8; page++) {
        f.resetFrame();
        f.key("pagedown");
        for (let i = 0; i < 8; i++) if (f.frame().includes(`detail ${i}`)) seen.add(`detail ${i}`);
      }
      f.key("pageup");
      f.key("pageup");
      f.key("pageup");
      f.key("pageup");
      f.key("pageup");
      f.key("pageup");
      f.key("pageup");
      if (f.frame().includes("detail 0")) seen.add("detail 0");
      expect(seen.size).toBe(8);
      f.key("return");
      expect(await choice).toBe("deny");
    } finally {
      f.terminal.close();
    }
  });

  it("shows the task prompt when empty and keeps it out of a person's draft", async () => {
    const f = fixture();
    try {
      const read = f.terminal.read();
      expect(f.frame()).toContain("What would you like to work on?");
      f.resetFrame();
      f.type("Keep my draft");
      expect(f.frame()).not.toContain("What would you like to work on?");
      f.key("return");
      expect(await read).toBe("Keep my draft");
    } finally {
      f.terminal.close();
    }
  });
});
