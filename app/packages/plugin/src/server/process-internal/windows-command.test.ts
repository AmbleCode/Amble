// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  findWindowsCommand,
  quoteWindowsCommand,
  windowsCommandLine,
  windowsPathEntries,
} from "./windows-command.js";
import { execCommand } from "../process.js";

const program = { commandScript: false } as const;
const script = { commandScript: true } as const;

describe("quoteWindowsCommand", () => {
  test("quotes a path with spaces and keeps cmd.exe syntax in it as text", () => {
    expect(quoteWindowsCommand("C:\\Program Files\\Anthropic\\claude.exe")).toBe(
      '"C:\\Program Files\\Anthropic\\claude.exe"',
    );
    expect(quoteWindowsCommand("C:\\Program Files (x86)\\Tool & Co\\run.cmd")).toBe(
      '"C:\\Program Files (x86)\\Tool & Co\\run.cmd"',
    );
  });

  test("leaves a plain or already quoted path as given", () => {
    expect(quoteWindowsCommand("C:\\nvm4w\\nodejs\\codex")).toBe("C:\\nvm4w\\nodejs\\codex");
    expect(quoteWindowsCommand('"C:\\Program Files\\x.exe"')).toBe('"C:\\Program Files\\x.exe"');
  });
});

describe("windowsCommandLine", () => {
  test("passes an argument without a cmd.exe metacharacter as given", () => {
    expect(windowsCommandLine("echo", ["hello", "--flag", "feature/x", "C:\\dir"], program)).toBe(
      '"echo hello --flag feature/x C:\\dir"',
    );
  });

  test("quotes and caret-escapes every other argument once, the qntm way", () => {
    expect(windowsCommandLine("node", ["feature&bugfix", "work profile", ""], program)).toBe(
      '"node ^"feature^&bugfix^" ^"work^ profile^" ^"^""',
    );
    // A caret before each `%` keeps cmd.exe from reading a variable name, inside the quotes too.
    expect(windowsCommandLine("node", ["%PATH%", "100% of %PATH%"], program)).toBe(
      '"node ^"^%PATH^%^" ^"100^%^ of^ ^%PATH^%^""',
    );
    // Backslashes before the closing quote double, as the program's argv parser expects.
    expect(windowsCommandLine("node", ["C:\\path with space\\"], program)).toBe(
      '"node ^"C:\\path^ with^ space\\\\^""',
    );
  });

  test("quotes =, comma and semicolon, where a batch script splits its arguments", () => {
    expect(windowsCommandLine("run.cmd", ["--profile=restricted", "a,b;c"], script)).toBe(
      '"run.cmd ^"--profile=restricted^" ^"a^,b^;c^""',
    );
  });

  test("escapes an argument with a quote twice for a batch script, which reads it again", () => {
    expect(windowsCommandLine("node", ['say "hi"'], program)).toBe('"node ^"say^ \\^"hi\\^"^""');
    expect(windowsCommandLine("run.cmd", ['say "hi"', "a & b"], script)).toBe(
      '"run.cmd ^^^"say^^^ \\^^^"hi\\^^^"^^^" ^"a^ ^&^ b^""',
    );
  });

  test("quotes the command path at the start of the line", () => {
    expect(windowsCommandLine("C:\\Program Files (x86)\\run.cmd", ["acp"], script)).toBe(
      '""C:\\Program Files (x86)\\run.cmd" acp"',
    );
  });

  test("refuses a line break, which ends a cmd.exe command whatever the quoting", () => {
    for (const argument of ["line one\nline two", "line one\r\n& calc"]) {
      expect(() => windowsCommandLine("run.cmd", ["--", argument], script)).toThrow(
        "cmd.exe cannot pass an argument with a line break to run.cmd",
      );
    }
  });
});

describe.runIf(process.platform === "win32")("batch argument execution", () => {
  // Real cmd.exe. The security review claimed a single escape let a metacharacter start a second
  // command through a `%*` forwarder. Re-checked with the review's own shapes on 2026-11-26: base
  // delivers every argument exactly and runs nothing else, and both proposed double-escape variants
  // broke `%~N` readers. This test keeps the real execution so the claim cannot come back untested.
  test("a forwarding batch script receives metacharacter arguments literally", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "windows-command-run-"));
    try {
      const shim = path.join(root, "forward.cmd");
      writeFileSync(
        shim,
        '@echo off\r\nnode -e "console.log(JSON.stringify(process.argv.slice(1)))" -- %*\r\n',
      );
      const args = [
        "a & echo INJECTED",
        "a | echo INJECTED",
        "%PATH%",
        "x^y",
        'say "hi"',
        "second",
      ];
      const result = await execCommand(shim, args, {
        env: {
          Path: `${path.dirname(process.execPath)};${path.join(process.env.SystemRoot ?? "C:\\Windows", "System32")}`,
        },
        shell: true,
      });
      // If a metacharacter started a second command, the injection's own output becomes another
      // line and the JSON parse below fails; the literal arguments also contain that word.
      expect(result.stdout.trim().split(/\r?\n/)).toHaveLength(1);
      expect(JSON.parse(result.stdout)).toEqual(args);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a batch script that reads %~1 gets each argument exactly", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "windows-command-reader-"));
    try {
      const shim = path.join(root, "read.cmd");
      writeFileSync(shim, '@echo off\r\n<nul set /p "=%~1|%~2|%~3"\r\nexit /b 0\r\n');
      const result = await execCommand(shim, ["x&y", "z", "w"], { shell: true });
      expect(result.stdout).toBe("x&y|z|w");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("findWindowsCommand", () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  test("finds a bare name on PATH with each PATHEXT extension, whatever the env key case", async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), "windows-command-empty-"));
    const tools = await mkdtemp(path.join(os.tmpdir(), "windows-command-tools-"));
    roots.push(empty, tools);
    await writeFile(path.join(tools, "agent.CMD"), "");
    const env = { Path: `${empty};${tools}`, PathExt: ".EXE;.CMD" };
    expect(findWindowsCommand("agent", env)).toBe(path.join(tools, "agent.CMD"));
    expect(findWindowsCommand("echo", env)).toBeUndefined();
    expect(findWindowsCommand("agent.cmd", env)).toBeUndefined();
    expect(findWindowsCommand(path.join(tools, "agent"), env)).toBeUndefined();
  });

  test("preserves PATH order when a quoted directory contains semicolons", async () => {
    const first = await mkdtemp(path.join(os.tmpdir(), "first tools;one;two-"));
    const second = await mkdtemp(path.join(os.tmpdir(), "second tools-"));
    roots.push(first, second);
    const a = path.join(first, "agent.CMD");
    const b = path.join(second, "agent.EXE");
    await writeFile(a, "");
    await writeFile(b, "");
    const lookup = (PATH: string) => findWindowsCommand("agent", { PATH, PATHEXT: ".EXE;.CMD" });
    expect(lookup('"' + first + '";' + second)).toBe(a);
    expect(lookup('"' + first + '"')).toBe(a);
    expect(lookup(' "' + first + '" ; ' + second + " ")).toBe(a);
    expect(lookup(';"' + second + '";"' + first + '"')).toBe(b);
    expect(lookup(first + ";" + second)).toBe(b);
    expect(lookup('"missing;' + second + ';missing"')).toBeUndefined();
    expect(lookup('"missing;' + second)).toBeUndefined();
  });
});

describe("windowsPathEntries", () => {
  test("splits unquoted semicolons while preserving quoted semicolons and handling edge cases", () => {
    expect([...windowsPathEntries('"C:\\Tools\\first;tools";C:\\Tools\\second')]).toEqual([
      "C:\\Tools\\first;tools",
      "C:\\Tools\\second",
    ]);
    expect([...windowsPathEntries(' "C:\\Tools\\first;tools" ; C:\\Tools\\second ')]).toEqual([
      "C:\\Tools\\first;tools",
      "C:\\Tools\\second",
    ]);
    expect([...windowsPathEntries(';;"";"   "; ;C:\\Tools\\only;;')]).toEqual(["C:\\Tools\\only"]);
    expect([...windowsPathEntries('C:\\Tools\\first;"C:\\missing;C:\\Tools\\second')]).toEqual([
      "C:\\Tools\\first",
    ]);
    expect([...windowsPathEntries('"C:\\Tools\\a""C:\\Tools\\b";C:\\Tools\\c')]).toEqual([
      "C:\\Tools\\c",
    ]);
    expect([
      ...windowsPathEntries('C:\\Tools\\a;"C:\\Tools\\b;c";"C:\\Program Files\\Tool";C:\\Tools\\d'),
    ]).toEqual(["C:\\Tools\\a", "C:\\Tools\\b;c", "C:\\Program Files\\Tool", "C:\\Tools\\d"]);
  });
});
