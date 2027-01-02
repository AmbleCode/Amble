// Holds both VT engines to what Amble's terminal depends on.
import { describe, expect, it } from "vitest";
import { createOscProgressScanner } from "./osc-progress-scanner.js";
import {
  createTerminalEmulator,
  resolveTerminalVtEngine,
  type TerminalEmulator,
  type TerminalVtEngine,
} from "./terminal-emulator.js";
import { resolveTerminalPalette } from "./terminal-palette.js";
import { createXtermReceiver, writeAndWait } from "./test-utils/xterm-receiver.js";

const DARK = resolveTerminalPalette({ foreground: "#e6e6e6", background: "#0b0b0b" });
const LIGHT = resolveTerminalPalette({ foreground: "#111111", background: "#fafafa" });

async function open(engine: TerminalVtEngine) {
  const replies: string[] = [];
  const titles: string[] = [];
  const progress: string[] = [];
  const shell: string[] = [];
  const emulator = await createTerminalEmulator({
    rows: 5,
    cols: 20,
    engine,
    palette: DARK,
    callbacks: {
      onWritePty: (data) => replies.push(data),
      onTitleChange: (title) => titles.push(title),
      onProgress: (data) => progress.push(data),
      onShellIntegration: (data) => shell.push(data),
    },
  });
  return { emulator, replies, titles, progress, shell };
}

function write(emulator: TerminalEmulator, data: string): Promise<void> {
  return new Promise((resolve) => emulator.write(data, resolve));
}

describe("terminal VT engine selection", () => {
  it("defaults to libghostty-vt and rolls back on request", () => {
    expect(resolveTerminalVtEngine({})).toBe("ghostty");
    expect(resolveTerminalVtEngine({ AMBLE_TERMINAL_VT_ENGINE: "xterm" })).toBe("xterm");
    expect(resolveTerminalVtEngine({ PASEO_TERMINAL_VT_ENGINE: " XTERM " })).toBe("xterm");
    expect(resolveTerminalVtEngine({ AMBLE_TERMINAL_VT_ENGINE: "other" })).toBe("ghostty");
  });
});

describe.each<TerminalVtEngine>(["ghostty", "xterm"])("%s terminal engine", (engine) => {
  it("really is that engine, not a silent fallback", async () => {
    expect((await open(engine)).emulator.engine).toBe(engine);
  });

  it.each([
    ["device attributes", "\x1b[c", "\x1b[?62;4;22c"],
    ["status", "\x1b[5n", "\x1b[0n"],
    ["cursor position", "ab\x1b[6n", "\x1b[1;3R"],
    ["extended cursor position", "ab\x1b[?6n", "\x1b[?1;3R"],
    ["color scheme", "\x1b[?996n", "\x1b[?997;1n"],
    ["color scheme mode", "\x1b[?2031$p", "\x1b[?2031;2$y"],
  ])("answers a %s query once", async (_name, query, reply) => {
    const session = await open(engine);
    await write(session.emulator, query);
    expect(session.replies).toEqual([reply]);
  });

  it.each([10, 11, 12])("answers the OSC %i color query once, ending in ST", async (code) => {
    const session = await open(engine);
    await write(session.emulator, `\x1b]${code};?\x07`);
    expect(session.replies).toHaveLength(1);
    expect(session.replies[0]).toBe(`\x1b]${code};${DARK.oscResponses.get(code as 10)}\x1b\\`);
  });

  it("reports a theme change only to a program that asked", async () => {
    const session = await open(engine);
    expect(session.emulator.setPalette(LIGHT)).toEqual({});
    await write(session.emulator, "\x1b[?2031h");
    expect(session.emulator.setPalette(DARK)).toEqual({ report: "\x1b[?997;1n" });
    expect(session.emulator.setPalette(DARK)).toEqual({});
  });

  it("reports titles, progress and command completion", async () => {
    const session = await open(engine);
    await write(session.emulator, "\x1b]0;one\x07\x1b]2;two\x1b\\");
    await write(session.emulator, "\x1b]9;4;1;5");
    await write(session.emulator, "0\x07\x1b]633;D;3\x07");
    expect(session.titles).toEqual(["one", "two"]);
    expect(session.progress).toEqual(["4;1;50"]);
    expect(session.shell).toEqual(["D;3"]);
  });

  it("captures lines, the screen tail and the exit output", async () => {
    const { emulator } = await open(engine);
    expect(emulator.hasOutput()).toBe(false);
    await write(emulator, "first\r\n" + "x".repeat(25) + "\r\nlast\r\n");
    expect(emulator.hasOutput()).toBe(true);
    expect(emulator.captureLines({ start: 0, end: 0 }).lines).toEqual(["first"]);
    expect(emulator.captureLines().totalLines).toBe(5);
    expect(emulator.readScreenTail(2)).toBe("last");
    expect(emulator.extractLastOutputLines(2)).toEqual(["x".repeat(25), "last"]);
  });

  it("replays history, wide text and cursor into a client", async () => {
    const { emulator } = await open(engine);
    const output = Array.from({ length: 12 }, (_, index) => `line ${index}`).join("\r\n");
    await write(emulator, `${output}\r\n\x1b[31mred\x1b[0m 👍🏽 é`);
    const client = createXtermReceiver({ rows: 5, cols: 20 });
    await writeAndWait(client, Buffer.from(emulator.serializeReplay()).toString("utf8"));
    const buffer = client.buffer.active;
    const lines = Array.from({ length: buffer.length }, (_, row) =>
      buffer.getLine(row)!.translateToString(true),
    );
    expect(lines[0]).toBe("line 0");
    expect(lines.at(-1)).toBe("red 👍🏽 é");
    expect(buffer.cursorX).toBe(8);
    expect(emulator.getRetainedHistoryLines()).toBe(8);
  });

  it("keeps the screen readable after the program exits", async () => {
    const { emulator } = await open(engine);
    await write(emulator, "bye");
    emulator.dispose();
    expect(emulator.rows).toBe(5);
    expect(emulator.extractLastOutputLines(1)).toEqual(["bye"]);
  });

  it("flushes later, never during the call", async () => {
    const { emulator } = await open(engine);
    let flushed = false;
    const done = new Promise<void>((resolve) =>
      emulator.flush(() => {
        flushed = true;
        resolve();
      }),
    );
    expect(flushed).toBe(false);
    await done;
  });
});

describe("OSC 9;4 progress scanner", () => {
  it("finds progress however the output is split", () => {
    const sequence = "text\x1b]9;4;1;20\x07more\x1b]9;4;0\x1b\\";
    for (let split = 0; split <= sequence.length; split += 1) {
      const seen: string[] = [];
      const scan = createOscProgressScanner((data) => seen.push(data));
      scan(sequence.slice(0, split));
      scan(sequence.slice(split));
      expect(seen).toEqual(["4;1;20", "4;0"]);
    }
  });

  it("ignores notifications, aborted and unterminated sequences", () => {
    const seen: string[] = [];
    const scan = createOscProgressScanner((data) => seen.push(data));
    scan("\x1b]9;done\x07\x1b]9;4;1\x18\x1b]9;4;" + "1".repeat(400));
    scan("\x07");
    expect(seen).toEqual([]);
  });
});
