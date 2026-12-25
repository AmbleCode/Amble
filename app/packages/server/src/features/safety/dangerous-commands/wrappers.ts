/**
 * Resolves a simple command's words to the program the shell will really run, peeling wrappers
 * (sudo, env, nice, timeout, xargs, busybox ...) with their own option grammar, and collecting the
 * scripts a carrier hands to another interpreter (sh -c, eval, su -c, env -S, ssh host cmd,
 * find -exec). Lookup modes (command -v, sudo -l, ionice -p) run nothing and resolve to null.
 *
 * Written for Amble in TypeScript.
 */
import { DYNAMIC } from "./shell-parse.js";

export interface Resolved {
  /** Lowercase basename of the program, `.exe` removed. */
  program: string;
  args: string[];
  /** Literal scripts handed to another interpreter. They are classified as commands. */
  carried: string[];
  /** Where in `args` the commands run by the carrier sit (find -exec), as [start, end). */
  carriedSpans: [number, number][];
  /** Text handed to an interpreter as source (`python -c`). Searched, not parsed as shell. */
  interpreterSource: string[];
  /** A shell or remote shell that reads its commands from standard input. */
  readsStdin: boolean;
  viaXargs: boolean;
  sudoStdin: boolean;
  findDelete: boolean;
}

export const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash", "fish", "csh", "tcsh"]);
export const INTERPRETERS = /^(python[0-9.]*|py|perl|ruby|php|node|nodejs|bun|deno|lua|osascript)$/;

const TRANSITIONS = new Set([
  "if",
  "then",
  "else",
  "elif",
  "do",
  "while",
  "until",
  "!",
  "{",
  "}",
  "fi",
  "done",
  "coproc",
]);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

export function baseName(word: string): string {
  const last = word.split(/[\\/]/).pop() ?? word;
  return last.toLowerCase().replace(/\.exe$/, "");
}

interface OptionSpec {
  /** Short options whose value is the rest of the cluster or the next word. */
  value?: string;
  /** Long options that take a separate value when written without `=`. */
  longValue?: readonly string[];
}
interface ParsedOptions {
  /** Option letters and long names seen, with values. */
  seen: { name: string; value?: string }[];
  rest: string[];
}

interface ShortBundleInput {
  arg: string;
  /** The following argument, which a value-taking letter consumes when nothing is attached. */
  next: string | undefined;
  spec: OptionSpec;
  seen: { name: string; value?: string }[];
}

/** Reads a `-abc` bundle into `seen`. Returns how many following arguments it consumed. */
function readShortBundle({ arg, next, spec, seen }: ShortBundleInput): number {
  for (let k = 1; k < arg.length; k += 1) {
    const letter = arg[k]!;
    if (spec.value?.includes(letter)) {
      const attached = arg.slice(k + 1);
      if (attached) {
        seen.push({ name: letter, value: attached });
        return 0;
      }
      seen.push({ name: letter, value: next });
      return 1;
    }
    seen.push({ name: letter });
  }
  return 0;
}

/** Option parsing for wrappers: bundles, attached values, `--`, stopping at the first operand. */
function parseOptions(args: string[], spec: OptionSpec): ParsedOptions {
  const seen: ParsedOptions["seen"] = [];
  let i = 0;
  for (; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === "--") {
      i += 1;
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      if (eq !== -1) seen.push({ name, value: arg.slice(eq + 1) });
      else if (spec.longValue?.includes(name)) {
        seen.push({ name, value: args[i + 1] });
        i += 1;
      } else seen.push({ name });
      continue;
    }
    if (arg.startsWith("-") && arg.length > 1) {
      i += readShortBundle({ arg, next: args[i + 1], spec, seen });
      continue;
    }
    break;
  }
  return { seen, rest: args.slice(i) };
}

const has = (options: ParsedOptions, ...names: string[]): boolean =>
  options.seen.some((option) => names.includes(option.name));
const valueOf = (options: ParsedOptions, ...names: string[]): string | undefined =>
  options.seen.find((option) => names.includes(option.name))?.value;

/** Splits a literal string into words the way `env -S` does (quotes and backslashes). */
export function splitWords(text: string): string[] {
  const words: string[] = [];
  let cur = "";
  let started = false;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length) cur += text[++i];
      else cur += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
    } else if (ch === "\\" && i + 1 < text.length) {
      cur += text[++i];
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) words.push(cur);
      cur = "";
      started = false;
    } else {
      cur += ch;
      started = true;
    }
  }
  if (started) words.push(cur);
  return words;
}

interface Peeled {
  /** Words to keep resolving. Absent when nothing further runs. */
  words?: string[];
  carried?: string[];
  mark?: Partial<Pick<Resolved, "viaXargs" | "sudoStdin">>;
}

const DURATION = /^(?:\+?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[smhd]?|\+?inf(?:inity)?)$/i;

const PEELERS: Record<string, (args: string[]) => Peeled> = {
  sudo: (args) => peelSudo(args),
  doas: (args) => peelSudo(args),
  env: (args) => peelEnv(args),
  nice: (args) => {
    // `nice -5 cmd`, `nice -n 5 cmd`, `nice --adjustment=5 cmd`.
    const rest = [...args];
    while (rest.length) {
      const arg = rest[0]!;
      if (arg === "--") {
        rest.shift();
        break;
      }
      if (arg === "-n" || arg === "--adjustment") rest.splice(0, 2);
      else if (/^-(?:n.+|-adjustment=.*|\d+)$/.test(arg)) rest.shift();
      else break;
    }
    return rest.length ? { words: rest } : {};
  },
  ionice: (args) => {
    const options = parseOptions(args, { value: "cnpPut", longValue: ["class", "classdata"] });
    return has(options, "p", "P", "u", "pid", "pgid", "uid") || !options.rest.length
      ? {}
      : { words: options.rest };
  },
  time: (args) => {
    const options = parseOptions(args, { value: "fo", longValue: ["format", "output"] });
    return options.rest.length ? { words: options.rest } : {};
  },
  nohup: (args) => (args.length ? { words: args } : {}),
  setsid: (args) => {
    const options = parseOptions(args, {});
    return options.rest.length ? { words: options.rest } : {};
  },
  stdbuf: (args) => {
    const options = parseOptions(args, { value: "ioe", longValue: ["input", "output", "error"] });
    return options.rest.length ? { words: options.rest } : {};
  },
  command: (args) => {
    const options = parseOptions(args, {});
    return has(options, "v", "V") || !options.rest.length ? {} : { words: options.rest };
  },
  builtin: (args) => (args.length ? { words: args } : {}),
  exec: (args) => {
    const options = parseOptions(args, { value: "a" });
    return options.rest.length ? { words: options.rest } : {};
  },
  timeout: (args) => {
    const options = parseOptions(args, { value: "sk", longValue: ["signal", "kill-after"] });
    const [duration, ...command] = options.rest;
    // timeout fails when the duration is not a number, so nothing runs.
    return duration !== undefined && DURATION.test(duration) && command.length
      ? { words: command }
      : {};
  },
  chroot: (args) => {
    const options = parseOptions(args, { longValue: ["userspec", "groups"] });
    return options.rest.length > 1 ? { words: options.rest.slice(1) } : {};
  },
  taskset: (args) => {
    const options = parseOptions(args, { value: "c" });
    if (has(options, "p", "pid")) return {};
    const rest = has(options, "c", "cpu-list") ? options.rest : options.rest.slice(1);
    return rest.length ? { words: rest } : {};
  },
  chrt: (args) => {
    const options = parseOptions(args, {});
    if (has(options, "p", "m", "max")) return {};
    return options.rest.length > 1 ? { words: options.rest.slice(1) } : {};
  },
  flock: (args) => {
    const options = parseOptions(args, { value: "wE", longValue: ["timeout"] });
    return options.rest.length > 1 && !has(options, "c", "command")
      ? { words: options.rest.slice(1) }
      : {};
  },
  busybox: (args) => busybox(args),
  toybox: (args) => busybox(args),
  xargs: (args) => {
    const options = parseOptions(args, {
      value: "aEIdLnPs",
      longValue: [
        "arg-file",
        "delimiter",
        "eof",
        "replace",
        "max-lines",
        "max-args",
        "max-procs",
        "max-chars",
      ],
    });
    return options.rest.length ? { words: options.rest, mark: { viaXargs: true } } : {};
  },
  su: (args) => peelSu(args, false),
  runuser: (args) => peelSu(args, true),
};

function busybox(args: string[]): Peeled {
  const first = args[0];
  return first === undefined || first.startsWith("-") ? {} : { words: args };
}

function peelSudo(args: string[]): Peeled {
  const options = parseOptions(args, {
    value: "ughpCDRTrtU",
    longValue: [
      "user",
      "group",
      "host",
      "prompt",
      "close-from",
      "chdir",
      "chroot",
      "role",
      "type",
      "command-timeout",
      "other-user",
    ],
  });
  const mark = has(options, "S", "stdin") ? { sudoStdin: true } : undefined;
  const lookup = has(
    options,
    "l",
    "list",
    "v",
    "validate",
    "V",
    "version",
    "K",
    "remove-timestamp",
  );
  if (lookup) return mark ? { mark } : {};
  if (has(options, "s", "shell", "i", "login")) {
    // The rest is one command line handed to the user's shell.
    return {
      carried: options.rest.length ? [options.rest.join(" ")] : [],
      ...(mark ? { mark } : {}),
    };
  }
  const markPart = mark ? { mark } : {};
  return options.rest.length ? { words: options.rest, ...markPart } : markPart;
}

function peelEnv(args: string[]): Peeled {
  const options = parseOptions(args, {
    value: "uCSP",
    longValue: ["unset", "chdir", "split-string"],
  });
  let rest = options.rest;
  const split = valueOf(options, "S", "split-string");
  if (split !== undefined) rest = [...splitWords(split), ...rest];
  // GNU env reads a lone `-` after its options as `-i`.
  else if (rest[0] === "-") rest = rest.slice(1);
  // GNU env then sets every operand holding `=`, whatever the name. An option that came out
  // of a split string is not an operand; it is read below.
  const assigns = (word: string) =>
    word.includes("=") && !(split !== undefined && word.startsWith("-"));
  while (rest.length && assigns(rest[0]!)) rest = rest.slice(1);
  if (split !== undefined && rest.length && rest[0]!.startsWith("-")) {
    // `env -S '-S reboot'`: the split string may itself carry options.
    return { words: ["env", ...rest] };
  }
  return rest.length ? { words: rest } : {};
}

interface SuBundle {
  /** The value of a `c` letter (the command string), when present. */
  command?: string;
  userFlag: boolean;
  consumedNext: boolean;
}

/** Reads a short-option bundle for su/runuser: the first value-taking letter ends it. */
function readSuBundle(arg: string, next: string | undefined): SuBundle {
  for (let k = 1; k < arg.length; k += 1) {
    const letter = arg[k]!;
    if (!"csgGuw".includes(letter)) continue;
    const attached = arg.slice(k + 1);
    const value = attached || (next ?? "");
    return {
      command: letter === "c" ? value : undefined,
      userFlag: letter === "u",
      consumedNext: !attached,
    };
  }
  return { userFlag: false, consumedNext: false };
}

function peelSu(args: string[], runuser: boolean): Peeled {
  const carried: string[] = [];
  const operands: string[] = [];
  let user = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === "--") {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith("--command=")) carried.push(arg.slice(10));
    else if (arg === "--command") carried.push(args[++i] ?? "");
    else if (arg.startsWith("--") || arg === "-") continue;
    else if (arg.startsWith("-") && arg.length > 1) {
      const bundle = readSuBundle(arg, args[i + 1]);
      if (bundle.consumedNext) i += 1;
      if (bundle.command !== undefined) carried.push(bundle.command);
      if (bundle.userFlag && runuser) user = true;
    } else operands.push(arg);
  }
  // runuser -u USER [--] COMMAND ... runs the command; otherwise operands are USER only.
  if (runuser && user && operands.length) return { words: operands, carried };
  return { carried };
}

/** Programs the shell resolves from words, peeling wrappers. Null when nothing runs. */
export function resolveWords(input: string[]): Resolved | null {
  let words = [...input];
  let viaXargs = false;
  let sudoStdin = false;
  const carried: string[] = [];
  for (let guard = 0; guard < 48; guard += 1) {
    while (words.length && (TRANSITIONS.has(words[0]!) || ASSIGNMENT.test(words[0]!)))
      words.shift();
    if (!words.length) break;
    if (words[0]!.includes(DYNAMIC)) return null;
    const peel = PEELERS[baseName(words[0]!)];
    if (!peel) break;
    const out = peel(words.slice(1));
    if (out.mark?.viaXargs) viaXargs = true;
    if (out.mark?.sudoStdin) sudoStdin = true;
    carried.push(...(out.carried ?? []));
    if (!out.words) {
      return carried.length || sudoStdin ? emptyResolved("", [], carried, { sudoStdin }) : null;
    }
    words = out.words;
  }
  if (!words.length) return carried.length ? emptyResolved("", [], carried, {}) : null;
  const program = baseName(words[0]!);
  const resolved = emptyResolved(program, words.slice(1), carried, { viaXargs, sudoStdin });
  addCarriers(resolved);
  return resolved;
}

function emptyResolved(
  program: string,
  args: string[],
  carried: string[],
  flags: Partial<Resolved>,
): Resolved {
  return {
    program,
    args,
    carried,
    carriedSpans: [],
    interpreterSource: [],
    readsStdin: false,
    viaXargs: false,
    sudoStdin: false,
    findDelete: false,
    ...flags,
  };
}

/** Walks backwards so each -exec knows its terminator without searching forward for it. */
function addFindCarriers(resolved: Resolved): void {
  const { args, carriedSpans } = resolved;
  let end = args.length;
  for (let i = args.length - 1; i >= 0; i -= 1) {
    const arg = args[i]!;
    if (arg === ";" || arg === "+") end = i;
    else if (arg === "-delete") resolved.findDelete = true;
    else if (["-exec", "-execdir", "-ok", "-okdir"].includes(arg) && end > i + 1) {
      carriedSpans.push([i + 1, end]);
    }
  }
  carriedSpans.reverse();
}

function addCarriers(resolved: Resolved): void {
  const { program, args } = resolved;
  if (SHELLS.has(program)) {
    const options = parseOptions(args, { value: "oO", longValue: ["rcfile", "init-file"] });
    if (has(options, "c")) {
      if (options.rest.length) resolved.carried.push(options.rest[0]!);
    } else if (!options.rest.length || has(options, "s")) resolved.readsStdin = true;
    return;
  }
  if (program === "eval") {
    // Bash's eval takes `--` before the text it runs.
    const text = args[0] === "--" ? args.slice(1) : args;
    if (text.length) resolved.carried.push(text.join(" "));
    return;
  }
  if (program === "ssh") {
    const options = parseOptions(args, { value: "bcDEeFIiJLlmOopQRSWw" });
    const [, ...command] = options.rest;
    if (command.length) resolved.carried.push(command.join(" "));
    else resolved.readsStdin = true;
    return;
  }
  if (program === "find") {
    addFindCarriers(resolved);
    return;
  }
  if (INTERPRETERS.test(program)) {
    const at = args.findIndex(
      (arg) => /^-[a-zA-Z]*[ceErR]$/.test(arg) || arg === "--eval" || arg === "--command",
    );
    if (at !== -1 && args[at + 1] !== undefined) resolved.interpreterSource.push(args[at + 1]!);
  }
}
