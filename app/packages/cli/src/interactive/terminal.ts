import { emitKeypressEvents, type Key } from "node:readline";
import type { ReadStream, WriteStream } from "node:tty";
import type { Choice, InteractiveTerminal, TerminalView } from "./contracts.js";
import { completeSlashCommand, interactiveCommands } from "./commands.js";
import { fitText, terminalText, wrapLines } from "./presentation.js";
import { header, paint, prompt, shortcuts, type RenderLine } from "./layout.js";

interface Picker {
  title: string;
  choices: Choice[];
  query: string;
  selected: number;
  details: string[];
  detailOffset: number;
  detailPageSize: number;
  resolve(value: string | null): void;
}

/** One owner for raw input, drawing, resize, drafts, and terminal restoration. */
export class Terminal implements InteractiveTerminal {
  private view: TerminalView = { title: "Home", context: "", status: "Connecting…", lines: [] };
  private chars: string[] = [];
  private cursor = 0;
  private history: string[] = [];
  private historyIndex = 0;
  private savedDraft = "";
  private pendingRead?: (value: string | null) => void;
  private picker?: Picker;
  private offset: number | null = null;
  private lastStart = 0;
  private pasted = false;
  private pasteCR = false;
  private closed = false;
  private readonly wasRaw: boolean;
  private readonly wasFlowing: boolean | null;
  private readonly dataListeners: Set<() => void>;
  private wrappedSource?: string[];
  private wrappedWidth = 0;
  private wrappedLines: string[] = [];
  private slashSelected = 0;
  private slashDismissed = false;
  private slashNavigated = false;

  constructor(
    private readonly input: ReadStream = process.stdin,
    private readonly output: WriteStream = process.stdout,
    private readonly color = !process.env.NO_COLOR,
  ) {
    this.wasRaw = input.isRaw;
    this.wasFlowing = input.readableFlowing;
    this.dataListeners = new Set(input.listeners("data").map((listener) => listener as () => void));
    emitKeypressEvents(input);
    input.on("keypress", this.onKey);
    input.setRawMode(true);
    input.resume();
    output.on("resize", this.draw);
    process.on("SIGTERM", this.onTerminate);
    output.write("\x1b[?1049h\x1b[?2004h");
    this.draw();
  }

  show(view: TerminalView): void {
    if (view.title !== this.view.title) this.offset = null;
    this.view = view;
    this.draw();
  }

  restoreDraft(text: string): void {
    this.chars = Array.from(text);
    this.cursor = this.chars.length;
    this.slashSelected = 0;
    this.slashDismissed = false;
    this.slashNavigated = false;
  }

  read(): Promise<string | null> {
    if (this.closed) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.pendingRead = resolve;
      this.draw();
    });
  }

  choose(title: string, choices: Choice[], details: string[] = []): Promise<string | null> {
    if (this.closed) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.picker = {
        title,
        choices,
        query: "",
        selected: 0,
        details,
        detailOffset: 0,
        detailPageSize: 1,
        resolve,
      };
      this.draw();
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingRead?.(null);
    this.picker?.resolve(null);
    this.pendingRead = undefined;
    this.picker = undefined;
    this.input.off("keypress", this.onKey);
    for (const listener of this.input.listeners("data")) {
      const callback = listener as () => void;
      if (!this.dataListeners.has(callback)) this.input.off("data", callback);
    }
    this.output.off("resize", this.draw);
    process.off("SIGTERM", this.onTerminate);
    this.input.setRawMode(this.wasRaw);
    if (!this.wasFlowing) this.input.pause();
    this.output.write("\x1b[?2004l\x1b[?1049l\x1b[?25h");
  }

  private readonly onTerminate = () => this.close();

  private choices(): Choice[] {
    const picker = this.picker;
    if (!picker) return [];
    const query = picker.query.toLocaleLowerCase();
    return picker.choices.filter((choice) =>
      `${choice.label} ${choice.hint ?? ""} ${choice.value}`.toLocaleLowerCase().includes(query),
    );
  }

  private finish(value: string | null, preserveDraft = false): void {
    const resolve = this.pendingRead;
    this.pendingRead = undefined;
    if (!preserveDraft) {
      if (value?.trim()) this.history = [...this.history, value].slice(-100);
      this.historyIndex = this.history.length;
      this.savedDraft = "";
      this.restoreDraft("");
    }
    resolve?.(value);
  }

  private historyStep(direction: number): void {
    if (this.historyIndex === this.history.length) this.savedDraft = this.chars.join("");
    this.historyIndex = Math.max(0, Math.min(this.history.length, this.historyIndex + direction));
    this.restoreDraft(this.history[this.historyIndex] ?? this.savedDraft);
  }

  private readonly editorActions: Record<string, () => void> = {
    pageup: () => {
      this.offset = Math.max(0, this.lastStart - 10);
    },
    pagedown: () => {
      this.offset = this.lastStart + 10;
    },
    escape: () => this.finish("/stop", true),
    "ctrl-c": () => {
      if (this.chars.length) this.restoreDraft("");
      else this.finish(null);
    },
    "ctrl-d": () => {
      if (!this.chars.length) this.finish(null);
    },
    "ctrl-j": () => {
      this.chars.splice(this.cursor++, 0, "\n");
    },
    "meta-return": () => {
      this.chars.splice(this.cursor++, 0, "\n");
    },
    return: () => {
      this.finish(this.chars.join(""));
      this.offset = null;
    },
    backspace: () => {
      if (this.cursor > 0) this.chars.splice(--this.cursor, 1);
    },
    delete: () => {
      this.chars.splice(this.cursor, 1);
    },
    left: () => {
      this.cursor = Math.max(0, this.cursor - 1);
    },
    right: () => {
      this.cursor = Math.min(this.chars.length, this.cursor + 1);
    },
    home: () => {
      this.cursor = 0;
    },
    "ctrl-a": () => {
      this.cursor = 0;
    },
    end: () => {
      this.cursor = this.chars.length;
    },
    "ctrl-e": () => {
      this.cursor = this.chars.length;
    },
    "ctrl-u": () => {
      this.chars.splice(0, this.cursor);
      this.cursor = 0;
    },
    up: () => this.historyStep(-1),
    down: () => this.historyStep(1),
    tab: () => {
      const matches = completeSlashCommand(this.chars.join(""));
      if (matches.length === 1) this.restoreDraft(matches[0]!);
      else if (matches.length) this.finish("/", true);
    },
  };

  private handlePicker(text: string, key: Key): void {
    const picker = this.picker!;
    const choices = this.choices();
    if (key.name === "escape" || (key.ctrl && (key.name === "c" || key.name === "d"))) {
      this.picker = undefined;
      picker.resolve(null);
    } else if (key.name === "return" || key.name === "enter") {
      const choice = choices[picker.selected];
      if (choice) {
        this.picker = undefined;
        picker.resolve(choice.value);
      }
    } else if (key.name === "up" || key.name === "down") {
      picker.selected = Math.max(
        0,
        Math.min(choices.length - 1, picker.selected + (key.name === "up" ? -1 : 1)),
      );
      picker.detailOffset = 0;
    } else if (key.name === "backspace") {
      picker.query = Array.from(picker.query).slice(0, -1).join("");
      picker.selected = 0;
    } else if (key.name === "pageup" || key.name === "pagedown") {
      const direction = key.name === "pageup" ? -1 : 1;
      picker.detailOffset = Math.max(0, picker.detailOffset + direction * picker.detailPageSize);
    } else if (text && !key.ctrl && !key.meta && !/\p{Cc}/u.test(text)) {
      picker.query += text;
      picker.selected = 0;
    }
  }

  private handlePaste(text: string, key: Key): void {
    if (this.picker) {
      if (!/\p{Cc}/u.test(text)) {
        this.picker.query += text;
        this.picker.selected = 0;
      }
      return;
    }
    if (!this.pendingRead) return;
    if (key.sequence === "\n" && this.pasteCR) {
      this.pasteCR = false;
      return;
    }
    this.pasteCR = key.sequence === "\r";
    let inserted: string[];
    if (key.name === "return" || key.name === "enter" || (key.ctrl && key.name === "j"))
      inserted = ["\n"];
    else if (key.name === "tab") inserted = ["\t"];
    else inserted = Array.from(terminalText(text).replace(/\p{Cc}/gu, ""));
    this.chars.splice(this.cursor, 0, ...inserted);
    this.cursor += inserted.length;
  }

  private slashChoices(): Choice[] {
    const text = this.chars.join("");
    if (!this.pendingRead || this.slashDismissed || !text.startsWith("/") || /\s/.test(text))
      return [];
    return interactiveCommands.filter((choice) => choice.value.startsWith(text));
  }

  private handleSlash(key: Key): boolean {
    const choices = this.slashChoices();
    if (!choices.length || key.ctrl || key.meta) return false;
    if (key.name === "up" || key.name === "down") {
      const step = key.name === "up" ? -1 : 1;
      this.slashSelected = Math.max(0, Math.min(choices.length - 1, this.slashSelected + step));
      this.slashNavigated = true;
      return true;
    }
    if (key.name === "escape") {
      this.slashDismissed = true;
      return true;
    }
    const selected = choices[this.slashSelected] ?? choices[0]!;
    if (key.name === "tab") {
      this.restoreDraft(selected.value);
      return true;
    }
    if (
      (key.name === "return" || key.name === "enter") &&
      (this.slashNavigated || this.chars.join("") !== "/")
    ) {
      this.finish(selected.value);
      this.offset = null;
      return true;
    }
    return false;
  }

  private readonly onKey = (text: string, key: Key = {}) => {
    if (this.closed) return;
    if (key.sequence === "\x1b[200~") {
      this.pasted = true;
      return;
    }
    if (key.sequence === "\x1b[201~") {
      this.pasted = false;
      return;
    }
    if (this.pasted) {
      this.handlePaste(text, key);
      this.draw();
      return;
    }
    if (this.picker) {
      this.handlePicker(text, key);
      this.draw();
      return;
    }
    if (!this.pendingRead) return;
    if (this.handleSlash(key)) {
      this.draw();
      return;
    }
    this.edit(text, key);
  };

  private edit(text: string, key: Key): void {
    const priorDraft = this.chars.join("");
    const name = key.name === "enter" ? "return" : key.name;
    let action = name ?? "";
    if (key.ctrl) action = `ctrl-${name}`;
    if (key.meta) action = `meta-${name}`;
    if (key.sequence === "\n" && !key.meta) action = "ctrl-j";
    const handler = this.editorActions[action];
    if (handler) handler();
    else if (text && !key.ctrl && !key.meta && !/\p{Cc}/u.test(text)) {
      const inserted = Array.from(terminalText(text));
      this.chars.splice(this.cursor, 0, ...inserted);
      this.cursor += inserted.length;
    }
    if (this.chars.join("") !== priorDraft) {
      this.slashSelected = 0;
      this.slashDismissed = false;
      this.slashNavigated = false;
    }
    this.draw();
  }

  private pickerLines(
    picker: Picker,
    choices: Choice[],
    width: number,
    bodyHeight: number,
  ): RenderLine[] {
    const selected = choices[picker.selected];
    const headingHeight = Math.min(2, Math.max(0, bodyHeight - 1));
    const details = wrapLines(
      [...picker.details, ...(selected?.hint ? [selected.hint] : [])],
      width - 4,
    );
    const detailHeight = details.length
      ? Math.max(0, Math.min(3, bodyHeight - headingHeight - Math.min(choices.length, 2)))
      : 0;
    picker.detailPageSize = Math.max(1, detailHeight);
    picker.detailOffset = Math.min(picker.detailOffset, Math.max(0, details.length - detailHeight));
    const choiceHeight = Math.max(1, bodyHeight - detailHeight - headingHeight);
    const start = Math.max(0, picker.selected - choiceHeight + 1);
    const headings: RenderLine[] = [
      { text: `  ${picker.title}`, tone: "heading" },
      {
        text: `  ${choices.length} of ${picker.choices.length} · Type to filter`,
        tone: "muted",
      },
    ];
    const lines: RenderLine[] = [
      ...headings.slice(0, headingHeight),
      ...choices.slice(start, start + choiceHeight).map((choice, index): RenderLine => {
        const isSelected = start + index === picker.selected;
        const commandWidth = width < 60 ? 12 : 16;
        const command = choice.value.startsWith("/") ? `${choice.value.padEnd(commandWidth)} ` : "";
        return {
          text: `  ${isSelected ? "›" : " "} ${command}${choice.label}`,
          tone: isSelected ? "selected" : undefined,
        };
      }),
    ];
    if (!choices.length)
      lines.push({ text: "  No matches. Change the search or press Esc.", tone: "muted" });
    while (lines.length < bodyHeight - detailHeight) lines.push({ text: "" });
    lines.push(
      ...details
        .slice(picker.detailOffset, picker.detailOffset + detailHeight)
        .map((text): RenderLine => ({ text: `    ${text}`, tone: "muted" })),
    );
    return lines;
  }

  private bodyLines(width: number, bodyHeight: number): RenderLine[] {
    if (this.wrappedSource !== this.view.lines || this.wrappedWidth !== width) {
      this.wrappedSource = this.view.lines;
      this.wrappedWidth = width;
      this.wrappedLines = wrapLines(this.view.lines, width - 2);
    }
    const wrapped = this.wrappedLines;
    const maximum = Math.max(0, wrapped.length - bodyHeight);
    this.lastStart = this.view.followTail ? maximum : 0;
    if (this.offset !== null) this.lastStart = Math.min(this.offset, maximum);
    return wrapped.slice(this.lastStart, this.lastStart + bodyHeight).map((text) => ({
      text: `  ${text}`,
      tone: this.view.emphasis?.includes(text) ? "heading" : undefined,
    }));
  }

  private readonly draw = () => {
    if (this.closed) return;
    const width = Math.max(1, (this.output.columns || 80) - 1);
    const rows = Math.max(8, this.output.rows || 24);
    const bodyHeight = rows - 7;
    const slashChoices = this.picker ? [] : this.slashChoices();
    const slashPicker: Picker | undefined = slashChoices.length
      ? {
          title: "Actions",
          choices: interactiveCommands,
          query: "",
          selected: this.slashSelected,
          details: [],
          detailOffset: 0,
          detailPageSize: 1,
          resolve: () => {},
        }
      : undefined;
    const lines = this.picker
      ? this.pickerLines(this.picker, this.choices(), width, bodyHeight)
      : this.contentLines(slashPicker, slashChoices, width, bodyHeight);
    const draft = this.picker ? Array.from(this.picker.query) : this.chars;
    const cursor = this.picker ? draft.length : this.cursor;
    const editor = prompt(draft, cursor, width, Boolean(this.picker));
    const divider = fitText("  " + "─".repeat(Math.max(0, width - 4)), width);
    const frame: RenderLine[] = [
      ...header(this.view),
      ...Array.from({ length: bodyHeight }, (_, index) => lines[index] ?? { text: "" }),
      { text: divider, tone: "muted" },
      editor.line,
      { text: divider, tone: "muted" },
      {
        text: slashPicker ? this.slashShortcuts(width) : shortcuts(width, Boolean(this.picker)),
        tone: "muted",
      },
    ];
    this.output.write(
      `\x1b[?25l\x1b[H\x1b[J${frame.map((line) => paint(line, width, this.color)).join("\r\n")}\x1b[${rows - 2};${editor.column}H\x1b[?25h`,
    );
  };

  private contentLines(
    picker: Picker | undefined,
    choices: Choice[],
    width: number,
    height: number,
  ): RenderLine[] {
    return picker
      ? this.pickerLines(picker, choices, width, height)
      : this.bodyLines(width, height);
  }

  private slashShortcuts(width: number): string {
    return width < 60
      ? "↑↓ · Tab · Enter · Esc"
      : "↑↓ choose   Tab complete   Enter open   Esc dismiss";
  }
}
