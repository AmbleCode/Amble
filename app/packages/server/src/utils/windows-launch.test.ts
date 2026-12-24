import { copyFileSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import {
  invalidateWindowsExecutableCache,
  resolveWindowsExecutable,
  resolveWindowsExecutableAsync,
  resolveWindowsRuntimeShim,
} from "./windows-launch.js";
import { execCommand } from "./spawn.js";
import { findExecutable } from "../executable-resolution/executable-resolution.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const directories: string[] = [];
function fixture() {
  const root = createTempDirSync("amble-windows-launch-", { cleanup: "manual" });
  directories.push(root);
  const bin = path.join(root, "bin with spaces");
  mkdirSync(bin);
  return { root, bin };
}

function nativeShim(target: string) {
  return `@ECHO off\nGOTO start\n:find_dp0\nSET dp0=%~dp0\nEXIT /b\n:start\nSETLOCAL\nCALL :find_dp0\n"%dp0%\\${target}"   %*\n`;
}
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});

describe.runIf(process.platform === "win32")("Windows executable selection", () => {
  test("detects npm native-executable shims and keeps cmd.exe metacharacters literal", async () => {
    const { root, bin } = fixture();
    const executable = path.join(bin, "opencode.exe");
    copyFileSync(process.execPath, executable);
    const shim = path.join(root, "opencode.cmd");
    writeFileSync(shim, nativeShim("bin with spaces\\opencode.exe").replaceAll("\n", "\r\n"));
    expect(resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toEqual({
      command: executable,
      args: [],
    });
    expect((await findExecutable(shim))?.toLowerCase()).toBe(shim.toLowerCase());
    const args = [
      '{"quoted":"json"}',
      "%AMBLE_ARG_SECRET% & echo injected",
      "$(literal)` & | > ^ !",
    ];
    const result = await execCommand(
      shim,
      ["-e", "console.log(JSON.stringify(process.argv.slice(1)))", "--", ...args],
      {
        env: { AMBLE_ARG_SECRET: "must-not-expand" },
        shell: true,
      },
    );
    expect(JSON.parse(result.stdout)).toEqual(args);
    // The launcher refuses a line break, which cmd.exe cannot pass to a script.
    await expect(execCommand(shim, ["line one\nline two"], { shell: true })).rejects.toThrow(
      "line break",
    );
  });

  test.each([
    nativeShim("provider.exe") + "echo extra\n",
    nativeShim("%CUSTOM_TARGET%\\provider.exe"),
    nativeShim("C:\\provider.exe"),
    nativeShim("provider.cmd"),
    nativeShim("provider.exe").replace("   %*", " --extra %*"),
    nativeShim("provider.exe").replace("CALL :find_dp0", "CALL :find_dp0\nSET CUSTOM=value"),
  ])("rejects extra behavior in a native forwarding shim: %s", (source) => {
    const { root } = fixture();
    writeFileSync(path.join(root, "provider.exe"), "fixture");
    const shim = path.join(root, "provider.cmd");
    writeFileSync(shim, source);
    expect(() => resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toThrow(
      "configure its executable",
    );
  });

  test("rejects native forwarding shims whose target is missing or a directory", () => {
    const { root } = fixture();
    const shim = path.join(root, "provider.cmd");
    writeFileSync(shim, nativeShim("provider.exe"));
    expect(() => resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toThrow(
      "configure its executable",
    );
    mkdirSync(path.join(root, "provider.exe"));
    expect(() => resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toThrow(
      "configure its executable",
    );
  });

  test("resolves a RubyGems binstub to the adjacent ruby executable and script", () => {
    const { root, bin } = fixture();
    const executable = path.join(bin, "ruby.exe");
    const entry = path.join(bin, "fastlane");
    writeFileSync(executable, "fixture");
    writeFileSync(entry, "fixture");
    const shim = path.join(bin, "fastlane.bat");
    // RubyGems writes this file, with CRLF, next to every installed executable.
    writeFileSync(shim, '@ECHO OFF\n@"%~dp0ruby.exe" "%~dpn0" %*\n'.replaceAll("\n", "\r\n"));
    expect(resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toEqual({
      command: executable,
      args: [entry],
    });
  });

  test("resolves a RubyGems binstub that names its script explicitly", () => {
    const { root, bin } = fixture();
    const executable = path.join(bin, "ruby.exe");
    const entry = path.join(bin, "fastlane");
    writeFileSync(executable, "fixture");
    writeFileSync(entry, "fixture");
    const shim = path.join(bin, "fastlane.bat");
    writeFileSync(shim, '@ECHO OFF\n@"%~dp0ruby.exe" "%~dp0fastlane" %*');
    expect(resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toEqual({
      command: executable,
      args: [entry],
    });
  });

  test.each([
    // Missing interpreter or entry point.
    '@ECHO OFF\n@"%~dp0ruby.exe" "%~dpn0" %*',
    // Extra commands after the forwarding line.
    '@ECHO OFF\n@"%~dp0ruby.exe" "%~dpn0" %*\necho extra',
    // Environment expansion in the interpreter or script name.
    '@ECHO OFF\n@"%~dp0%RUBY_EXE%" "%~dpn0" %*',
    // Absolute or escaping targets.
    '@ECHO OFF\n@"C:\\ruby.exe" "%~dpn0" %*',
    '@ECHO OFF\n@"%~dp0..\\ruby.exe" "%~dpn0" %*',
  ])("rejects RubyGems binstubs with other behavior: %s", (source) => {
    const { root, bin } = fixture();
    const shim = path.join(bin, "fastlane.bat");
    writeFileSync(shim, source);
    expect(() => resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toThrow(
      "configure its executable",
    );
  });

  test.each(["npm", "npx"] as const)(
    "preserves %s CLI prefix dispatch with literal argv",
    async (cli) => {
      const { root, bin } = fixture();
      const variable = `${cli.toUpperCase()}_CLI_JS`;
      const shim = path.join(root, `${cli}.cmd`);
      // npm's distributed launcher, including the global-prefix upgrade selection.
      writeFileSync(
        shim,
        `:: Created by npm, please don't edit manually.
@ECHO OFF

SETLOCAL

SET "NODE_EXE=%~dp0\\node.exe"
IF NOT EXIST "%NODE_EXE%" (
  SET "NODE_EXE=node"
)

SET "NPM_PREFIX_JS=%~dp0\\node_modules\\npm\\bin\\npm-prefix.js"
SET "${variable}=%~dp0\\node_modules\\npm\\bin\\${cli}-cli.js"
FOR /F "delims=" %%F IN ('CALL "%NODE_EXE%" "%NPM_PREFIX_JS%"') DO (
  SET "NPM_PREFIX_${variable}=%%F\\node_modules\\npm\\bin\\${cli}-cli.js"
)
IF EXIST "%NPM_PREFIX_${variable}%" (
  SET "${variable}=%NPM_PREFIX_${variable}%"
)

"%NODE_EXE%" "%${variable}%" %*
`,
      );
      const localBin = path.join(root, "node_modules", "npm", "bin");
      const globalBin = path.join(bin, "node_modules", "npm", "bin");
      mkdirSync(localBin, { recursive: true });
      mkdirSync(globalBin, { recursive: true });
      writeFileSync(path.join(localBin, "npm-prefix.js"), `console.log(${JSON.stringify(bin)});`);
      writeFileSync(
        path.join(localBin, `${cli}-cli.js`),
        'process.stdout.write(JSON.stringify({entry:"local",args:process.argv.slice(2)}));',
      );
      const selectedEntry = path.join(globalBin, `${cli}-cli.js`);
      writeFileSync(
        selectedEntry,
        'process.stdout.write(JSON.stringify({entry:"global",args:process.argv.slice(2)}));',
      );
      const args = ['{"quoted":"json"}', "second %AMBLE_ARG_SECRET% & echo injected"];
      const options = {
        env: { Path: path.dirname(process.execPath), AMBLE_ARG_SECRET: "must-not-expand" },
      };
      const global = await execCommand(shim, args, options);
      expect(JSON.parse(global.stdout)).toEqual({ entry: "global", args });
      rmSync(selectedEntry);
      const local = await execCommand(shim, args, options);
      expect(JSON.parse(local.stdout)).toEqual({ entry: "local", args });
      await expect(execCommand(shim, ["first line\nsecond"], options)).rejects.toThrow(
        "line break",
      );
    },
  );

  test("uses child PATH and PATHEXT ordering without inheriting the host PATH", () => {
    const { root, bin } = fixture();
    writeFileSync(path.join(bin, "provider.cmd"), "fixture");
    writeFileSync(path.join(bin, "provider.exe"), "fixture");
    const options = { cwd: root, env: { Path: `"${bin}"`, PathExt: ".CMD;.EXE" } };
    expect(resolveWindowsExecutable("provider", options)).toBe(path.join(bin, "provider.CMD"));
    expect(
      resolveWindowsExecutable("provider", {
        ...options,
        env: { PATH: bin, PATHEXT: ".EXE;.CMD" },
      }),
    ).toBe(path.join(bin, "provider.EXE"));
    expect(resolveWindowsExecutable("provider", { cwd: root, env: {} })).toBeNull();
  });

  test("ignores interpreter associations and resolves literal paths from the child cwd", () => {
    const { root, bin } = fixture();
    writeFileSync(path.join(bin, "provider.ps1"), "fixture");
    writeFileSync(path.join(bin, "provider.exe"), "fixture");
    const env = { PATH: bin, PATHEXT: ".PS1;.EXE" };
    expect(resolveWindowsExecutable("provider", { cwd: root, env })).toBe(
      path.join(bin, "provider.EXE"),
    );
    expect(resolveWindowsExecutable("bin with spaces/provider", { cwd: root, env: {} })).toBe(
      path.join(bin, "provider.EXE"),
    );
  });

  test.each([
    '@echo off\nsetlocal\n"C:\\node.exe" "C:\\entry.js" %*\necho extra',
    '@echo off\nsetlocal\n"%CUSTOM_NODE%" "C:\\entry.js" %*',
    '@echo off\nsetlocal\n"C:\\node.exe" --extra "C:\\entry.js" %*',
  ])("rejects unsupported wrapper semantics: %s", (source) => {
    const { root } = fixture();
    const shim = path.join(root, "provider.cmd");
    writeFileSync(shim, source);
    expect(() => resolveWindowsRuntimeShim(shim, { cwd: root, env: {} })).toThrow(
      "configure its executable",
    );
  });

  test("async resolution agrees with the synchronous lookup and survives cache invalidation", async () => {
    const { root, bin } = fixture();
    writeFileSync(path.join(bin, "provider.exe"), "fixture");
    const launch = { cwd: root, env: { PATH: `${root};${bin}`, PATHEXT: ".COM;.EXE" } };
    const expected = path.join(bin, "provider.EXE");
    expect(await resolveWindowsExecutableAsync("provider", launch)).toBe(expected);
    expect(resolveWindowsExecutable("provider", launch)).toBe(expected);
    // Removing the binary must not keep serving the cached path.
    rmSync(path.join(bin, "provider.exe"));
    expect(resolveWindowsExecutable("provider", launch)).toBeNull();
    invalidateWindowsExecutableCache("provider");
    expect(await resolveWindowsExecutableAsync("provider", launch)).toBeNull();
  });

  test("a cached shim resolution is revalidated when the shim or its target changes", () => {
    const { root, bin } = fixture();
    const executable = path.join(bin, "opencode.exe");
    copyFileSync(process.execPath, executable);
    const shim = path.join(root, "opencode.cmd");
    const valid = nativeShim("bin with spaces\\opencode.exe").replaceAll("\n", "\r\n");
    writeFileSync(shim, valid);
    const launch = { cwd: root, env: {} };
    const first = resolveWindowsRuntimeShim(shim, launch);
    expect(first).toEqual({ command: executable, args: [] });
    // Callers may mutate the returned args; the cache must not alias them.
    first.args.push("mutated");
    expect(resolveWindowsRuntimeShim(shim, launch)).toEqual({ command: executable, args: [] });
    // Rewriting the shim to unsupported behavior must throw, never return the stale result.
    writeFileSync(shim, valid + "echo extra\r\n");
    const later = new Date(Date.now() + 5_000);
    utimesSync(shim, later, later);
    expect(() => resolveWindowsRuntimeShim(shim, launch)).toThrow("configure its executable");
    // Restore, cache again, then delete the target: resolution must fail again.
    writeFileSync(shim, valid);
    expect(resolveWindowsRuntimeShim(shim, launch).command).toBe(executable);
    rmSync(executable);
    expect(() => resolveWindowsRuntimeShim(shim, launch)).toThrow("configure its executable");
  });
});
