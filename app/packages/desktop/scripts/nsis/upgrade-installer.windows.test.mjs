import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Native acceptance fixture: actual electron-builder NSIS install/uninstall,
// production preflight, real window/process/file locks, isolated product identity.
// The small inert payload is not installed Lyre or its daemon implementation.
const here = path.dirname(fileURLToPath(import.meta.url));
const foundation = path.resolve(here, "../../../..");
const ps = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32/WindowsPowerShell/v1.0/powershell.exe",
);
const literal = (value) => `'${value.replaceAll("'", "''")}'`;
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

async function run(command, args, options = {}) {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, ...options });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function waitFor(check, description) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Timed out: ${description}`);
}

// A user name longer than eight characters gives the account an 8.3 TEMP such as
// C:\Users\LYRETE~1\AppData\Local\Temp. NSIS then runs the old uninstaller
// from that spelling while Windows reports the long image path.
function shortTempDirectory() {
  const long = mkdtempSync(path.join(os.tmpdir(), "lyre-nsis-short-temp-long-name-"));
  const probe = spawnSync(
    ps,
    [
      "-NoProfile",
      "-Command",
      `(New-Object -ComObject Scripting.FileSystemObject).GetFolder(${literal(long)}).ShortPath`,
    ],
    { encoding: "utf8" },
  );
  const short = probe.stdout.trim();
  if (short.includes("~")) return { long, short };
  rmSync(long, { recursive: true, force: true });
  return null;
}

// The second scenario builds the baseline from the shipped 0.1.8 scripts, as
// the public 0.1.8 installer and uninstaller contain them, and upgrades it with
// the current installer while TEMP is an 8.3 path.
for (const shortTemp of [false, true])
  test(
    `real NSIS upgrade refuses busy files, preserves data and reopens only when requested${
      shortTemp ? " with an 8.3 TEMP" : ""
    }`,
    {
      skip: process.platform !== "win32",
      timeout: 360_000,
    },
    async (t) => {
      const shortArea = shortTemp ? shortTempDirectory() : null;
      if (shortTemp && !shortArea) {
        t.skip("this volume does not create 8.3 names");
        return;
      }
      const root = mkdtempSync(path.join(os.tmpdir(), "lyre-nsis-upgrade-"));
      const payload = path.join(root, "payload");
      const project = path.join(root, "project");
      const install = path.join(root, "installed");
      const home = path.join(root, "user");
      const product = `Lyre Upgrade Fixture ${path.basename(root)}`;
      const children = [];
      const logs = [];
      let installed = false;
      const env = {
        ...process.env,
        USERPROFILE: home,
        AMBLE_HOME: path.join(home, ".amble"),
        PASEO_HOME: path.join(home, ".amble"),
        ...(shortArea ? { TEMP: shortArea.short, TMP: shortArea.short } : {}),
      };
      for (const dir of [payload, project, path.join(payload, "resources/bin"), env.AMBLE_HOME])
        mkdirSync(dir, { recursive: true });
      const marker = path.join(env.AMBLE_HOME, "stop");
      const ready = path.join(home, "desktop-ready");
      const relaunched = path.join(root, "relaunch-receipt.txt");
      const sentinel = path.join(env.AMBLE_HOME, "saved-draft.json");
      writeFileSync(sentinel, '{"draft":"preserve me","connection":"fixture-only"}\n');
      const sentinelHash = hash(sentinel);
      const fixtureCode = `
using System;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
public static class Fixture {
  private delegate IntPtr Procedure(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  private static Procedure procedure = Handle;
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] private struct WindowClass {
    public uint size, style; public Procedure callback; public int classExtra, windowExtra;
    public IntPtr instance, icon, cursor, background; public string menu, name; public IntPtr smallIcon;
  }
  [StructLayout(LayoutKind.Sequential)] private struct Message {
    public IntPtr window; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; public uint privateValue;
  }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern ushort RegisterClassEx(ref WindowClass value);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr CreateWindowEx(uint extra, string type, string title, uint style, int x, int y, int width, int height, IntPtr owner, IntPtr menu, IntPtr instance, IntPtr parameter);
  [DllImport("user32.dll")] private static extern int GetMessage(out Message value, IntPtr window, uint min, uint max);
  [DllImport("user32.dll")] private static extern bool TranslateMessage(ref Message value);
  [DllImport("user32.dll")] private static extern IntPtr DispatchMessage(ref Message value);
  [DllImport("user32.dll")] private static extern IntPtr DefWindowProc(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr window);
  [DllImport("user32.dll")] private static extern void PostQuitMessage(int code);
  private static IntPtr Handle(IntPtr window, uint message, IntPtr wParam, IntPtr lParam) {
    if (message == 0x0010) { DestroyWindow(window); return IntPtr.Zero; }
    if (message == 0x0002) { PostQuitMessage(0); return IntPtr.Zero; }
    return DefWindowProc(window, message, wParam, lParam);
  }
  public static void Main(string[] args) {
    if (Array.IndexOf(args, "--updated") >= 0) {
      var directory = AppDomain.CurrentDomain.BaseDirectory;
      File.WriteAllLines(Path.Combine(directory, "..", "relaunch-receipt.txt"), new [] {
        System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName,
        File.ReadAllText(Path.Combine(directory, "version.txt")),
        String.Join(" ", args)
      });
      return;
    }
    var home = Environment.GetEnvironmentVariable("AMBLE_HOME");
    if (args.Length > 0) {
      if (args[0] == "supervisor-entrypoint.js") File.WriteAllText(Path.Combine(home, "lyre.pid"), "{\\"pid\\":" + System.Diagnostics.Process.GetCurrentProcess().Id + ",\\"desktopManaged\\":true}");
      var deadline = DateTime.UtcNow.AddSeconds(100);
      while (!File.Exists(Path.Combine(home, "stop")) && DateTime.UtcNow < deadline) Thread.Sleep(50);
      return;
    }
    var type = new WindowClass { size = (uint)Marshal.SizeOf(typeof(WindowClass)), callback = procedure, name = "Chrome_WidgetWin_1" };
    if (RegisterClassEx(ref type) == 0) throw new Exception("register");
    var window = CreateWindowEx(0, type.name, "Isolated Lyre installer fixture", 0x00CF0000, -3000, -3000, 200, 100, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
    if (window == IntPtr.Zero) throw new Exception("window");
    File.WriteAllText(Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE"), "desktop-ready"), "ready");
    Message message;
    while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref message); DispatchMessage(ref message); }
  }
}`;
      const compile = path.join(root, "compile.ps1");
      writeFileSync(
        compile,
        `$ErrorActionPreference='Stop'\nAdd-Type -OutputType WindowsApplication -OutputAssembly ${literal(
          path.join(payload, "Lyre Foundation.exe"),
        )} -TypeDefinition @'\n${fixtureCode}\n'@\n`,
      );
      writeFileSync(
        path.join(payload, "resources/bin/paseo.cmd"),
        `@echo off\r\necho stopped>"${marker}"\r\nexit /b 0\r\n`,
      );
      const build = async (version, nsisDir) => {
        writeFileSync(
          path.join(project, "package.json"),
          JSON.stringify({
            name: "lyre-installer-fixture",
            version,
            description: "Isolated native installer test",
            author: "Lyre",
            main: "index.js",
          }),
        );
        writeFileSync(path.join(payload, "version.txt"), version);
        if (version === "1.0.0")
          writeFileSync(path.join(payload, "old-only.txt"), "must be removed by upgrade");
        else rmSync(path.join(payload, "old-only.txt"));
        const output = path.join(root, version);
        const config = path.join(root, `${version}.json`);
        writeFileSync(
          config,
          JSON.stringify({
            appId: `net.lyrestudio.installer-fixture.${path.basename(root)}`,
            productName: product,
            executableName: "Lyre Foundation",
            electronVersion: JSON.parse(
              readFileSync(path.join(foundation, "node_modules/electron/package.json")),
            ).version,
            directories: { output },
            win: { signAndEditExecutable: false, target: ["nsis"] },
            nsis: {
              oneClick: false,
              perMachine: false,
              allowElevation: false,
              allowToChangeInstallationDirectory: true,
              include: path.join(nsisDir, "installer.nsh"),
              runAfterFinish: false,
              createDesktopShortcut: false,
              createStartMenuShortcut: false,
              artifactName: "fixture-${version}.exe",
            },
          }),
        );
        const result = await run(
          process.execPath,
          [
            path.join(foundation, "node_modules/electron-builder/cli.js"),
            "--projectDir",
            project,
            "--prepackaged",
            payload,
            "--config",
            config,
            "--win",
            "nsis",
            "--x64",
            "--publish",
            "never",
          ],
          { timeout: 90_000 },
        );
        logs.push(result);
        assert.equal(result.code, 0, result.stdout + result.stderr);
        // Start installers by their long path, as Explorer does, while env.TEMP stays short.
        return realpathSync.native(path.join(output, `fixture-${version}.exe`));
      };
      try {
        const compiled = await run(
          ps,
          ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", compile],
          { timeout: 15_000 },
        );
        assert.equal(compiled.code, 0, compiled.stderr);
        const baseline =
          process.env.LYRE_NSIS_BASELINE_DIR ??
          (shortTemp ? path.join(here, "baseline-0.1.8") : here);
        const oldInstaller = await build("1.0.0", baseline);
        const updatedInstaller = await build("1.0.1", here);
        const original = await run(oldInstaller, ["/S", `/D=${install}`], { env, timeout: 30_000 });
        assert.equal(original.code, 0, original.stderr);
        installed = true;
        assert.equal(readFileSync(path.join(install, "version.txt"), "utf8"), "1.0.0");
        assert.equal(existsSync(relaunched), false);
        const exe = path.join(install, "Lyre Foundation.exe");
        for (const args of [[], ["supervisor-entrypoint.js"], ["terminal-worker-process.js"]]) {
          children.push(spawn(exe, args, { env, windowsHide: true, stdio: "ignore" }));
        }
        await waitFor(
          () => existsSync(ready) && existsSync(path.join(env.AMBLE_HOME, "lyre.pid")),
          "fixture app and host ready",
        );
        const blocked = await run(updatedInstaller, ["/S", `/D=${install}`], {
          env,
          timeout: 30_000,
        });
        assert.equal(blocked.code, 2, "silent install must refuse active Lyre");
        assert.equal(readFileSync(path.join(install, "version.txt"), "utf8"), "1.0.0");
        assert.ok(existsSync(path.join(install, "old-only.txt")));
        assert.equal(existsSync(relaunched), false);
        // A silent update that stays blocked must not leave the computer without the app.
        const gaveUp = await run(
          updatedInstaller,
          ["/S", "--updated", "--force-run", `/D=${install}`],
          { env, timeout: 100_000 },
        );
        assert.equal(gaveUp.code, 2, gaveUp.stdout + gaveUp.stderr);
        await waitFor(() => existsSync(relaunched), "blocked update reopens the installed app");
        assert.equal(readFileSync(relaunched, "utf8").trim().split(/\r?\n/)[1], "1.0.0");
        rmSync(relaunched);
        const stopped = await run(
          ps,
          [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            path.join(here, "upgrade-preflight.ps1"),
            "-InstallDir",
            install,
            "-Action",
            "stop",
          ],
          { env, timeout: 50_000 },
        );
        assert.equal(stopped.code, 0, stopped.stdout + stopped.stderr);
        await waitFor(
          () => children.every((child) => child.exitCode !== null),
          "all fixture desktop, supervisor and worker processes exit",
        );
        rmSync(marker, { force: true });
        const lingering = spawn(exe, ["terminal-worker-process.js"], {
          env,
          windowsHide: true,
          stdio: "ignore",
        });
        children.push(lingering);
        const quitting = setTimeout(() => writeFileSync(marker, "stop"), 8_000);
        const replacement = await run(updatedInstaller, ["/S", "--updated", `/D=${install}`], {
          env,
          timeout: 100_000,
        });
        clearTimeout(quitting);
        assert.equal(replacement.code, 0, replacement.stdout + replacement.stderr);
        assert.equal(readFileSync(path.join(install, "version.txt"), "utf8"), "1.0.1");
        assert.equal(existsSync(path.join(install, "old-only.txt")), false);
        assert.equal(hash(sentinel), sentinelHash);
        assert.equal(existsSync(relaunched), false, "install-on-quit must keep the app closed");

        const restart = await run(
          updatedInstaller,
          ["/S", "--updated", "--force-run", `/D=${install}`],
          { env, timeout: 30_000 },
        );
        assert.equal(restart.code, 0, restart.stdout + restart.stderr);
        await waitFor(() => existsSync(relaunched), "silent update reopens the installed app");
        const receipt = readFileSync(relaunched, "utf8").trim().split(/\r?\n/);
        assert.equal(path.resolve(receipt[0]), path.resolve(exe));
        assert.equal(receipt[1], "1.0.1");
        assert.equal(receipt[2], "--updated");
        assert.equal(hash(sentinel), sentinelHash);
        // Explicit _?= prevents NSIS relocating itself: exercise the original
        // self-detection bug through the newly generated real uninstaller.
        const uninstaller = path.join(install, "Uninstall Lyre Foundation.exe");
        assert.ok(existsSync(uninstaller), "builder names the uninstaller after executableName");
        // NSIS relocates an Apps and features uninstall to TEMP before running it
        // with _?=; a short TEMP makes that copy's path an 8.3 spelling.
        const relocated = shortArea ? path.join(shortArea.short, "Au_.exe") : uninstaller;
        if (shortArea) copyFileSync(uninstaller, relocated);
        const removed = await run(relocated, ["/S", "--updated", `_?=${install}`], {
          env,
          timeout: 30_000,
        });
        assert.equal(removed.code, 0, removed.stdout + removed.stderr);
        installed = false;
        assert.equal(existsSync(exe), false);
        assert.equal(hash(sentinel), sentinelHash);
        console.log(
          JSON.stringify({
            oldInstallerSha256: hash(oldInstaller),
            newInstallerSha256: hash(updatedInstaller),
            baseline,
            shortTemp: shortTemp ? shortArea.short : false,
            preflightSha256: hash(path.join(here, "upgrade-preflight.ps1")),
            installerMacroSha256: hash(path.join(here, "installer.nsh")),
            busyRefused: true,
            stoppedProcesses: children.length,
            replaced: true,
            obsoleteFilesRemoved: true,
            savedDataRetained: true,
            silentRestartReopened: true,
            installOnQuitStayedClosed: true,
            inPlaceUninstallerPassed: true,
          }),
        );
      } finally {
        for (const child of children) {
          if (child.exitCode === null) {
            const exited = new Promise((resolve) => child.once("exit", resolve));
            child.kill();
            await exited;
          }
        }
        if (installed) {
          const uninstaller = path.join(install, "Uninstall Lyre Foundation.exe");
          if (existsSync(uninstaller)) {
            const cleanup = await run(uninstaller, ["/S", "--updated"], { env, timeout: 30_000 });
            logs.push({ stage: "cleanup", ...cleanup });
            if (cleanup.code === 0) installed = false;
          }
        }
        if (process.env.LYRE_NSIS_TEST_EVIDENCE) {
          writeFileSync(
            process.env.LYRE_NSIS_TEST_EVIDENCE,
            JSON.stringify({ root, logs }, null, 2),
          );
        }
        assert.equal(path.resolve(path.dirname(root)), path.resolve(os.tmpdir()));
        assert.match(path.basename(root), /^lyre-nsis-upgrade-/);
        if (!installed) {
          await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
          if (shortArea)
            await rm(shortArea.long, {
              recursive: true,
              force: true,
              maxRetries: 10,
              retryDelay: 100,
            });
        }
      }
    },
  );
