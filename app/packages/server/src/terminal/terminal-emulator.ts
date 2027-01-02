// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The VT engine behind a terminal session. libghostty-vt (adapted from Paseo's
// headless-terminal.ts, Apache-2.0) is the default; the headless xterm engine Amble
// shipped before it stays available as AMBLE_TERMINAL_VT_ENGINE=xterm and takes over
// when libghostty-vt cannot load.
import { TerminalInputModeTracker } from "@getpaseo/protocol/terminal-input-mode";
import { readAmbleEnv } from "../utils/amble-env.js";
import { loadGhosttyVtModule, type GhosttyVtModule } from "./ghostty-vt/index.js";
import { createHeadlessTerminal } from "./headless-terminal.js";
import { createOscProgressScanner } from "./osc-progress-scanner.js";
import {
  bufferLogicalLines,
  bufferRowSource,
  captureTerminalLines,
  lastOutputLines,
  type CaptureTerminalLinesOptions,
  type CaptureTerminalLinesResult,
} from "./terminal-capture.js";
import {
  formatColorSchemeModeReport,
  formatColorSchemeReport,
  type ResolvedTerminalPalette,
} from "./terminal-palette.js";
import type { TerminalReplayOptions } from "./terminal-replay.js";
import { createTerminalSerializer } from "./terminal-serializer.js";

const DEC_COLOR_SCHEME_REPORTING_MODE = 2031;
const SCROLLBACK_LINES = 10_000;
// libghostty drops history a page at a time, which can leave less than the limit it was given.
// It is given room to spare, and what is read back is cut to the limit.
const GHOSTTY_SCROLLBACK_SPARE_LINES = 2_000;
const GHOSTTY_SCROLLBACK_MAX_BYTES = 32 * 1024 * 1024;

export type TerminalVtEngine = "ghostty" | "xterm";

export interface TerminalEmulatorCallbacks {
  /** Replies to terminal queries, to be written to the PTY. */
  onWritePty(data: string): void;
  /** OSC 0 / OSC 2. */
  onTitleChange(title: string): void;
  /** OSC 9;4 progress, as the text after `ESC ] 9;`. */
  onProgress(data: string): void;
  /** The text after `ESC ] 633;`. */
  onShellIntegration(data: string): void;
}

export interface TerminalEmulatorOptions {
  rows: number;
  cols: number;
  /** Omit until a client has reported its theme colors. */
  palette?: ResolvedTerminalPalette;
  callbacks: TerminalEmulatorCallbacks;
  /** False on Windows ConPTY, which keeps its own screen buffer. libghostty-vt only. */
  resizePullScrollback?: boolean;
  engine?: TerminalVtEngine;
}

export interface TerminalEmulator {
  readonly engine: TerminalVtEngine;
  readonly rows: number;
  readonly cols: number;
  /** `onCommitted` runs once the bytes are on the screen: immediately for libghostty-vt. */
  write(data: string, onCommitted: () => void): void;
  /** Runs `onFlushed` later, once everything written so far is on the screen. */
  flush(onFlushed: () => void): void;
  resize(cols: number, rows: number): void;
  /** Returns the unsolicited color scheme report owed to the program, if any. */
  setPalette(palette: ResolvedTerminalPalette): { report?: string };
  getRetainedHistoryLines(): number;
  serializeReplay(options?: TerminalReplayOptions): Uint8Array;
  getInputModePreamble(): string;
  captureLines(options?: CaptureTerminalLinesOptions): CaptureTerminalLinesResult;
  /** The last `maxRows` rows as plain text, without trailing blank rows. */
  readScreenTail(maxRows: number): string;
  /** The last `limit` unwrapped lines, without leading or trailing blanks. */
  extractLastOutputLines(limit: number): string[];
  hasOutput(): boolean;
  dispose(): void;
}

export function resolveTerminalVtEngine(env: NodeJS.ProcessEnv = process.env): TerminalVtEngine {
  const value = readAmbleEnv(env, "TERMINAL_VT_ENGINE")?.trim().toLowerCase();
  return value === "xterm" ? "xterm" : "ghostty";
}

let ghosttyModule: Promise<GhosttyVtModule> | undefined;

function loadGhostty(): Promise<GhosttyVtModule> {
  ghosttyModule ??= loadGhosttyVtModule().catch((error: unknown) => {
    ghosttyModule = undefined;
    throw error;
  });
  return ghosttyModule;
}

export async function createTerminalEmulator(
  options: TerminalEmulatorOptions,
): Promise<TerminalEmulator> {
  if ((options.engine ?? resolveTerminalVtEngine()) === "xterm") {
    return createXtermEmulator(options);
  }
  try {
    return createGhosttyEmulator(await loadGhostty(), options);
  } catch (error) {
    console.warn("libghostty-vt did not start; this terminal uses the xterm engine.", error);
    return createXtermEmulator(options);
  }
}

function tailText(rows: string[]): string {
  let end = rows.length;
  while (end > 0 && rows[end - 1]!.trim().length === 0) {
    end -= 1;
  }
  return rows.slice(0, end).join("\n");
}

const DEFAULT_COLOR_REPLY_PREFIXES = ["\x1b]10;", "\x1b]11;", "\x1b]12;"];

/** Keeps libghostty-vt's replies to what Amble's terminals have always answered. */
function toAmbleReply(reply: string): string | undefined {
  // OSC 4 / 21 would report libghostty's own palette rather than the theme in view, and
  // XTVERSION would promise programs Ghostty-only features.
  if (reply.startsWith("\x1b]4;") || reply.startsWith("\x1b]21;") || reply.startsWith("\x1bP>|")) {
    return undefined;
  }
  if (DEFAULT_COLOR_REPLY_PREFIXES.some((prefix) => reply.startsWith(prefix))) {
    return reply.endsWith("\x07") ? `${reply.slice(0, -1)}\x1b\\` : reply;
  }
  // libghostty-vt adds a page number to DECXCPR (`CSI ? row ; col ; page R`).
  if (reply.startsWith("\x1b[?") && reply.endsWith("R")) {
    const [row, column] = reply.slice(3, -1).split(";");
    return `\x1b[?${row};${column}R`;
  }
  return reply;
}

function createGhosttyEmulator(
  ghostty: GhosttyVtModule,
  options: TerminalEmulatorOptions,
): TerminalEmulator {
  const { callbacks } = options;
  let palette = options.palette;
  let disposed = false;
  let trapped = false;
  // Callbacks fire inside the WASM write. They are delivered after it returns, so a
  // listener that reads the screen never re-enters the engine.
  const events: Array<() => void> = [];
  const inputModes = new TerminalInputModeTracker();
  const progress = createOscProgressScanner((data) => callbacks.onProgress(data));
  const terminal = ghostty.createTerminal({
    rows: options.rows,
    cols: options.cols,
    scrollbackLines: SCROLLBACK_LINES + GHOSTTY_SCROLLBACK_SPARE_LINES,
    scrollbackMaxBytes: GHOSTTY_SCROLLBACK_MAX_BYTES,
    resizePullScrollback: options.resizePullScrollback,
    palette,
    callbacks: {
      onWritePty: (data) => {
        const reply = toAmbleReply(data);
        if (reply !== undefined) events.push(() => callbacks.onWritePty(reply));
      },
      onTitleChange: (title) => events.push(() => callbacks.onTitleChange(title)),
      onUnknownOsc: (content) => {
        if (content.startsWith("633;")) {
          events.push(() => callbacks.onShellIntegration(content.slice(4)));
        }
      },
      onRecovered: (error) => {
        trapped = true;
        inputModes.reset();
        console.warn(
          "libghostty-vt trapped; that terminal was reset to an empty screen.",
          error.message,
        );
      },
    },
  });

  const deliver = (): void => {
    for (const event of events.splice(0)) {
      if (!disposed) event();
    }
  };
  const readRows = (startRow: number, endRow: number): string[] =>
    terminal.formatPlainRange({ startRow, endRow });
  /** The oldest row within the history limit. */
  const firstKeptRow = (): number =>
    Math.max(0, terminal.getTotalRows() - terminal.getSize().rows - SCROLLBACK_LINES);

  return {
    engine: "ghostty",
    get rows() {
      return terminal.getSize().rows;
    },
    get cols() {
      return terminal.getSize().cols;
    },
    write(data, onCommitted) {
      trapped = false;
      terminal.write(data);
      // A write that trapped was discarded with the old screen; its modes never applied.
      // The tracker's own replies are dropped: libghostty-vt has already answered.
      if (!trapped) inputModes.feed(data);
      progress(data);
      deliver();
      onCommitted();
    },
    // Never synchronous: a subscriber must get its unsubscribe function first.
    flush: (onFlushed) => queueMicrotask(onFlushed),
    resize(cols, rows) {
      terminal.resize(cols, rows);
      deliver();
    },
    setPalette(next) {
      const schemeChanged = next.colorScheme !== palette?.colorScheme;
      palette = next;
      terminal.setDefaultColors(next);
      deliver();
      return schemeChanged && terminal.isColorSchemeReportingEnabled()
        ? { report: formatColorSchemeReport(next.colorScheme) }
        : {};
    },
    getRetainedHistoryLines: () => Math.min(SCROLLBACK_LINES, terminal.getRetainedHistoryLines()),
    serializeReplay: (replayOptions) =>
      terminal.serializeReplay({
        scrollbackLines: Math.min(
          SCROLLBACK_LINES,
          replayOptions?.scrollbackLines ?? SCROLLBACK_LINES,
        ),
      }),
    getInputModePreamble: () => inputModes.getPreamble(),
    captureLines: (captureOptions) => {
      const first = firstKeptRow();
      return captureTerminalLines(
        {
          totalRows: terminal.getTotalRows() - first,
          readRows: (startRow, endRow) => readRows(first + startRow, first + endRow),
        },
        captureOptions,
      );
    },
    readScreenTail(maxRows) {
      const total = terminal.getTotalRows();
      return total === 0 ? "" : tailText(readRows(Math.max(0, total - maxRows), total - 1));
    },
    extractLastOutputLines(limit) {
      const total = terminal.getTotalRows();
      if (total === 0) return [];
      const lines = terminal.formatPlainRange({
        startRow: firstKeptRow(),
        endRow: total - 1,
        unwrap: true,
      });
      return lastOutputLines(lines, limit);
    },
    hasOutput: () => terminal.hasOutput(),
    // The exit path still reads the screen, size and replay. Each terminal has its own
    // WASM instance, so its memory goes away with the last reference to the session.
    dispose() {
      disposed = true;
      events.length = 0;
    },
  };
}

function createXtermEmulator(options: TerminalEmulatorOptions): TerminalEmulator {
  const { callbacks } = options;
  let palette = options.palette;
  let colorSchemeReportingEnabled = false;
  let disposed = false;
  const inputModes = new TerminalInputModeTracker();
  const terminal = createHeadlessTerminal({
    rows: options.rows,
    cols: options.cols,
    scrollback: SCROLLBACK_LINES,
  });
  const serialize = createTerminalSerializer(terminal);
  const cursorReport = (prefix: string): string => {
    const buffer = terminal.buffer.active;
    return `\x1b[${prefix}${buffer.cursorY + 1};${buffer.cursorX + 1}R`;
  };

  terminal.parser.registerOscHandler(9, (data) => {
    if (data.startsWith("4;")) callbacks.onProgress(data);
    return false;
  });
  // Respond to DA1 queries (CSI c or CSI 0 c) — apps like nvim query terminal capabilities
  terminal.parser.registerCsiHandler({ final: "c" }, (params) => {
    if (params.length === 0 || (params.length === 1 && params[0] === 0)) {
      callbacks.onWritePty("\x1b[?62;4;22c");
      return true;
    }
    return false;
  });
  terminal.parser.registerCsiHandler({ final: "n" }, (params) => {
    if (params.length !== 1) return false;
    if (params[0] === 5) {
      callbacks.onWritePty("\x1b[0n");
      return true;
    }
    if (params[0] === 6) {
      callbacks.onWritePty(cursorReport(""));
      return true;
    }
    return false;
  });
  terminal.parser.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
    if (params.includes(DEC_COLOR_SCHEME_REPORTING_MODE)) colorSchemeReportingEnabled = true;
    return false;
  });
  terminal.parser.registerCsiHandler({ prefix: "?", final: "l" }, (params) => {
    if (params.includes(DEC_COLOR_SCHEME_REPORTING_MODE)) colorSchemeReportingEnabled = false;
    return false;
  });
  terminal.parser.registerEscHandler({ final: "c" }, () => {
    colorSchemeReportingEnabled = false;
    return false;
  });
  terminal.parser.registerCsiHandler({ prefix: "?", intermediates: "$", final: "p" }, (params) => {
    if (params.length === 1 && params[0] === DEC_COLOR_SCHEME_REPORTING_MODE) {
      callbacks.onWritePty(formatColorSchemeModeReport(colorSchemeReportingEnabled));
      return true;
    }
    return false;
  });
  terminal.parser.registerCsiHandler({ prefix: "?", final: "n" }, (params) => {
    if (params.length !== 1) return false;
    if (params[0] === 6) {
      callbacks.onWritePty(cursorReport("?"));
      return true;
    }
    if (params[0] === 996) {
      if (!palette) return false;
      callbacks.onWritePty(formatColorSchemeReport(palette.colorScheme));
      return true;
    }
    return false;
  });
  for (const code of [10, 11, 12] as const) {
    terminal.parser.registerOscHandler(code, (data) => {
      if (data.trim() !== "?") return false;
      const response = palette?.oscResponses.get(code);
      if (!response) return false;
      callbacks.onWritePty(`\x1b]${code};${response}\x1b\\`);
      return true;
    });
  }
  terminal.onTitleChange((title) => callbacks.onTitleChange(title));
  terminal.parser.registerOscHandler(633, (data) => {
    callbacks.onShellIntegration(data);
    return true;
  });

  return {
    engine: "xterm",
    get rows() {
      return terminal.rows;
    },
    get cols() {
      return terminal.cols;
    },
    write(data, onCommitted) {
      terminal.write(data, () => {
        if (disposed) return;
        // Commit protocol modes with the parsed bytes, so a replay cut cannot
        // combine an older xterm buffer with modes from queued future output.
        for (const response of inputModes.feed(data).responses) callbacks.onWritePty(response);
        onCommitted();
      });
    },
    flush(onFlushed) {
      terminal.write("", () => {
        if (!disposed) onFlushed();
      });
    },
    resize: (cols, rows) => terminal.resize(cols, rows),
    setPalette(next) {
      const schemeChanged = next.colorScheme !== palette?.colorScheme;
      palette = next;
      return schemeChanged && colorSchemeReportingEnabled
        ? { report: formatColorSchemeReport(next.colorScheme) }
        : {};
    },
    getRetainedHistoryLines: () => terminal.buffer.normal.baseY,
    serializeReplay: serialize,
    getInputModePreamble: () => inputModes.getPreamble(),
    captureLines: (captureOptions) =>
      captureTerminalLines(bufferRowSource(terminal.buffer.active), captureOptions),
    readScreenTail(maxRows) {
      const buffer = terminal.buffer.active;
      const rows: string[] = [];
      for (let row = Math.max(0, buffer.length - maxRows); row < buffer.length; row += 1) {
        rows.push(buffer.getLine(row)?.translateToString(true) ?? "");
      }
      return tailText(rows);
    },
    extractLastOutputLines: (limit) =>
      lastOutputLines(bufferLogicalLines(terminal.buffer.active), limit),
    hasOutput() {
      const buffer = terminal.buffer.active;
      for (let row = 0; row < buffer.length; row++) {
        if (buffer.getLine(row)?.translateToString(true).trim()) return true;
      }
      return false;
    },
    dispose() {
      disposed = true;
      inputModes.reset();
      terminal.dispose();
    },
  };
}
