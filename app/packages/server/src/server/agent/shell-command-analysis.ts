// Based on hermes-agent agent/verification_evidence.py (`_split_shell_segments`,
// `_strip_command_prefix`) and agent/subagents/receipts.py (`_is_check`, `_own_status`), MIT,
// Copyright (c) 2025 Nous Research.
// Reads one shell command line: its segments, whether a segment is a test, lint, type or build run,
// and whether its exit code is provably that check's own.

const RUNNERS = new Set([
  "pytest",
  "py.test",
  "tox",
  "nox",
  "vitest",
  "jest",
  "mocha",
  "mypy",
  "pyright",
  "eslint",
  "ctest",
  "tsc",
  "tsgo",
  "oxlint",
  "playwright-test",
]);
const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const PM_SUBCOMMANDS = new Set(["test", "lint", "typecheck", "check", "build"]);
const SUBCOMMANDS: Record<string, ReadonlySet<string>> = {
  cargo: new Set(["test", "check", "clippy", "build"]),
  go: new Set(["test", "vet", "build"]),
  ruff: new Set(["check", "format"]),
  make: new Set(["test", "check", "lint"]),
  mvn: new Set(["test", "verify"]),
  gradle: new Set(["test", "check"]),
  gradlew: new Set(["test", "check"]),
  dotnet: new Set(["test", "build"]),
  playwright: new Set(["test"]),
};
for (const manager of PACKAGE_MANAGERS) SUBCOMMANDS[manager] = PM_SUBCOMMANDS;
const LAUNCHERS = new Set(["npx", "uvx", "bunx"]);
const SHELLS = new Set(["bash", "sh", "zsh"]);
const UV_RUN_FLAGS = new Set([
  "--frozen",
  "--locked",
  "--no-sync",
  "--no-project",
  "--isolated",
  "--offline",
  "--active",
  "-q",
  "--quiet",
  "--all-extras",
  "--dev",
  "--no-dev",
  "--",
]);
const INFO_ONLY = new Set([
  "--version",
  "--help",
  "-h",
  "--collect-only",
  "--co",
  "--list",
  "--fixtures",
  "--markers",
  "--setup-only",
  "--setup-plan",
  "--listTests",
  "--print-config",
  "--showConfig",
  "--notest",
  "--no-run",
  "-l",
]);
// Exit 0 with one of these says nothing about the tree: the runner was told to ignore failures,
// skip, or rewrite files.
const UNPROVING = new Set([
  "--exit-zero",
  "-i",
  "--ignore-errors",
  "--if-present",
  "--fix",
  "--unsafe-fixes",
  "--passWithNoTests",
  "--suppress-no-test-exit-code",
  "--watch",
  "--install-types",
]);
const OPTS_ENV = /(?:^|\s)\w*OPTS\w*=/;
const PYTHON = /^python[\d.]*$/;
const FD_DUP = /\b2>&1\b/g;
const SHELL_SYNTAX = /[\n\r#;|<>`&]|\$\(/;

// Status-preserving wrappers -> (options that still run the child, options taking a value).
const WRAPPER_OPTIONS: Record<string, { flags: ReadonlySet<string>; valued: ReadonlySet<string> }> =
  {
    timeout: {
      flags: new Set(["-p", "--preserve-status", "-f", "--foreground", "-v", "--verbose"]),
      valued: new Set(["-s", "--signal", "-k", "--kill-after"]),
    },
    nice: { flags: new Set(), valued: new Set(["-n", "--adjustment"]) },
    nohup: { flags: new Set(), valued: new Set() },
    stdbuf: {
      flags: new Set(),
      valued: new Set(["-i", "-o", "-e", "--input", "--output", "--error"]),
    },
  };
const TIMEOUT_DURATION = /^\d+(?:\.\d+)?[smhd]?$/;

export interface ShellSegment {
  tokens: string[];
}

/** POSIX `shlex.split`: quotes and backslash escapes. Null for an unbalanced quote or escape. */
function shlexSplit(raw: string): string[] | null {
  const tokens: string[] = [];
  let current = "";
  let inToken = false;
  let quote: string | null = null;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]!;
    if (quote === "'") {
      if (char === "'") quote = null;
      else current += char;
    } else if (quote === '"') {
      if (char === '"') quote = null;
      else if (char === "\\" && '"\\$`\n'.includes(raw[index + 1] ?? "")) {
        index += 1;
        current += raw[index]!;
      } else current += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      inToken = true;
    } else if (char === "\\") {
      if (index + 1 >= raw.length) return null;
      index += 1;
      current += raw[index]!;
      inToken = true;
    } else if (/\s/.test(char)) {
      if (inToken) tokens.push(current);
      current = "";
      inToken = false;
    } else {
      current += char;
      inToken = true;
    }
  }
  if (quote) return null;
  if (inToken) tokens.push(current);
  return tokens;
}

/**
 * Tokenize top-level shell commands, keeping their control operators out. Returns [] for anything
 * unparseable (unbalanced quotes, an empty segment, a trailing operator other than `;`) so callers
 * never match a partial parse.
 */
export function splitShellSegments(command: string): ShellSegment[] {
  const raws: Array<{ raw: string; operator: string | null }> = [];
  let start = 0;
  let quote: string | null = null;
  let escaped = false;
  let index = 0;
  while (index < command.length) {
    const char = command[index]!;
    if (escaped || (char === "\\" && quote !== "'")) {
      escaped = !escaped;
      index += 1;
      continue;
    }
    if (quote || char === "'" || char === '"') {
      quote = char === quote ? null : (quote ?? char);
      index += 1;
      continue;
    }
    let operator: string | null = null;
    const two = command.slice(index, index + 2);
    if (two === "&&" || two === "||" || two === "|&") operator = two;
    else if (char === "\n") operator = ";";
    else if (char === ";" || char === "|") operator = char;
    else if (
      char === "&" &&
      (index === 0 || !"<>".includes(command[index - 1]!)) &&
      !command.startsWith("&>", index)
    )
      operator = char;
    if (operator === null) {
      index += 1;
      continue;
    }
    const raw = command.slice(start, index).trim();
    if (!raw) return [];
    raws.push({ raw, operator });
    index += char === "\n" ? 1 : operator.length;
    start = index;
  }
  if (quote || escaped) return [];
  const trailing = command.slice(start).trim();
  if (trailing) raws.push({ raw: trailing, operator: null });
  else if (raws.length > 0 && raws[raws.length - 1]!.operator !== ";") return [];
  const segments: ShellSegment[] = [];
  for (const { raw } of raws) {
    const tokens = shlexSplit(raw);
    if (!tokens || tokens.length === 0) return [];
    segments.push({ tokens });
  }
  return segments;
}

function wrapperOptionWidth(
  token: string,
  flags: ReadonlySet<string>,
  valued: ReadonlySet<string>,
): number {
  if (flags.has(token)) return 1;
  if (valued.has(token)) return 2;
  for (const option of valued) {
    if (option.startsWith("--") ? token.startsWith(`${option}=`) : token.startsWith(option))
      return 1;
  }
  return 0;
}

function skipWrapper(tokens: string[], at: number): number | null {
  const { flags, valued } = WRAPPER_OPTIONS[tokens[at]!]!;
  const isTimeout = tokens[at] === "timeout";
  let i = at + 1;
  while (i < tokens.length && tokens[i]!.startsWith("-") && tokens[i] !== "--") {
    const width = wrapperOptionWidth(tokens[i]!, flags, valued);
    if (!width) return null;
    i += width;
  }
  if (tokens[i] === "--") i += 1;
  if (isTimeout) {
    if (i >= tokens.length || !TIMEOUT_DURATION.test(tokens[i]!)) return null;
    i += 1;
  }
  return i;
}

/** Remove harmless command prefixes: env assignments, command/time/noglob, status-preserving wrappers. */
export function stripCommandPrefix(tokens: string[]): string[] {
  let i = tokens[0] === "env" ? 1 : 0;
  while (i < tokens.length && tokens[i]!.includes("=") && !tokens[i]!.startsWith("-")) i += 1;
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (token === "command" || token === "time" || token === "noglob") i += 1;
    else if (Object.hasOwn(WRAPPER_OPTIONS, token)) {
      const child = skipWrapper(tokens, i);
      if (child === null) break;
      i = child;
    } else break;
  }
  return tokens.slice(i);
}

function basename(value: string): string {
  return value.split(/[\\/]/).pop() ?? value;
}

/** True when the segment's command (not an argument to grep, pip or cat) is a test, lint, type or build run. */
export function isCheck(input: string[]): boolean {
  let tokens = stripCommandPrefix(input);
  if (tokens[0] === "uv" && tokens[1] === "run") {
    tokens = tokens.slice(2);
    while (tokens.length > 0 && UV_RUN_FLAGS.has(tokens[0]!)) tokens = tokens.slice(1);
    // An option that takes a value (`--with pytest`): what follows is not known to be the command.
    if (tokens[0]?.startsWith("-")) return false;
  }
  while (
    tokens.length > 0 &&
    (LAUNCHERS.has(basename(tokens[0]!)) ||
      (PACKAGE_MANAGERS.has(tokens[0]!) && tokens[1] === "exec"))
  ) {
    tokens = tokens.slice(tokens[1] === "exec" ? 2 : 1);
  }
  if (tokens.length > 1 && SHELLS.has(tokens[0]!) && !tokens[1]!.startsWith("-")) {
    tokens = tokens.slice(1);
  }
  if (tokens.length === 0 || tokens.some((token) => INFO_ONLY.has(token))) return false;
  const head = basename(tokens[0]!);
  const rest = tokens.slice(1);
  if (PYTHON.test(head)) {
    // `python [-flags] -m pytest`: the module must be the first thing python is asked to run.
    let first = rest.findIndex(
      (token) => !token.startsWith("-") || token === "-m" || token === "-c",
    );
    if (first < 0) first = rest.length;
    return rest[first] === "-m" && (rest[first + 1] === "pytest" || rest[first + 1] === "unittest");
  }
  if (RUNNERS.has(head) || head === "run_tests.sh" || tokens[0]!.endsWith("scripts/check"))
    return true;
  // Rewrites files: an edit, not a verdict.
  if (
    head === "ruff" &&
    rest.includes("format") &&
    !rest.includes("--check") &&
    !rest.includes("--diff")
  )
    return false;
  let words = rest.filter((token) => !token.startsWith("-"));
  if (PACKAGE_MANAGERS.has(head) && words[0] === "run") words = words.slice(1);
  const verb = words[0]?.split(":")[0];
  return verb !== undefined && (SUBCOMMANDS[head]?.has(verb) ?? false);
}

/**
 * `{ isCheck, passed, cd }` for the command as sent. `passed` is null when the exit code is not
 * provably the check's own. Exit 0 proves a pass for one shape only: checks, optionally after `cd`
 * steps, joined by nothing but `&&`. A non-zero exit is a failure in every shape.
 */
export function ownStatus(
  rawCommand: string,
  exitCode: number,
): { isCheck: boolean; passed: boolean | null; cd: string } {
  const raw = rawCommand.trim();
  const segments = splitShellSegments(raw);
  const checks = new Set<number>();
  segments.forEach((segment, i) => {
    if (isCheck(segment.tokens)) checks.add(i);
  });
  if (checks.size === 0) return { isCheck: false, passed: null, cd: "" };
  const firstCheck = Math.min(...checks);
  const before = segments.slice(0, firstCheck).toReversed();
  const cdSegment = before.find((s) => s.tokens[0] === "cd" && s.tokens.length === 2);
  const cd = cdSegment?.tokens[1] ?? "";
  if (exitCode !== 0) return { isCheck: true, passed: false, cd };
  const plain =
    !SHELL_SYNTAX.test(raw.replace(FD_DUP, "").replaceAll("&&", "")) &&
    !OPTS_ENV.test(raw) &&
    segments.every((segment, i) =>
      checks.has(i)
        ? !segment.tokens.some((token) => UNPROVING.has(token))
        : segment.tokens[0] === "cd",
    );
  return { isCheck: true, passed: plain ? true : null, cd };
}
