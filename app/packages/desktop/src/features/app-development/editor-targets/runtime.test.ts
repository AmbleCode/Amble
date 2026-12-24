// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { SpawnOptions } from "node:child_process";
import { spawn as nodeSpawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { listAvailableEditorTargets, openEditorTarget } from "./registry.js";
import { createEditorTargetRuntime } from "./runtime.js";
import { zedTarget } from "./targets/zed.js";

interface SpawnRecord {
  command: string;
  args: string[];
  options: SpawnOptions;
  unrefed: boolean;
}

async function removeEditorFixture(root: string): Promise<void> {
  if (
    path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir()) ||
    !path.basename(root).startsWith("amble-editor-argv-")
  ) {
    throw new Error("Unexpected editor fixture cleanup path");
  }
  await rm(root, { recursive: true, force: true });
}

function recordSpawns(records: SpawnRecord[]) {
  return (command: string, args: string[], options: SpawnOptions) => {
    const record = { command, args, options, unrefed: false };
    records.push(record);
    const child = {
      once(event: "error" | "spawn", handler: (error?: Error) => void) {
        if (event === "spawn") queueMicrotask(() => handler());
        return child;
      },
      unref() {
        record.unrefed = true;
      },
    };
    return child;
  };
}

describe("editor target runtime", () => {
  // Prepared for the audit's reserved test slot. This launches only an inert
  // local argument recorder, never an editor, daemon or provider.
  it.skipIf(process.platform !== "win32").each(["cmd", "bat"])(
    "preserves literal paths and setup in an actual Windows .%s wrapper",
    async (extension) => {
      const root = await mkdtemp(path.join(os.tmpdir(), "amble-editor-argv-"));
      const recorder = path.join(root, "record.cjs");
      const output = path.join(root, "arguments.json");
      const shim = path.join(root, `record %AMBLE_EDITOR_ARGUMENT% & ! ^.${extension}`);
      let completion: Promise<void> | undefined;
      try {
        await writeFile(
          recorder,
          `require('node:assert/strict').equal(process.env.AMBLE_EDITOR_WRAPPER_RAN, 'yes'); require('node:fs').writeFileSync(${JSON.stringify(output)}, JSON.stringify(process.argv.slice(2)));`,
        );
        await writeFile(
          shim,
          `@echo off\r\nsetlocal\r\nset "AMBLE_EDITOR_WRAPPER_RAN=yes"\r\n"${process.execPath}" "${recorder}" %*\r\n`,
        );
        const runtime = createEditorTargetRuntime({
          platform: "win32",
          env: { ...process.env, AMBLE_EDITOR_ARGUMENT: "expanded-value" },
          spawn: (command, args, options) => {
            const child = nodeSpawn(command, args, { ...options, windowsHide: true });
            completion = new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => {
                child.kill();
                reject(new Error("Inert editor argument fixture timed out"));
              }, 3000);
              child.once("error", (error) => {
                clearTimeout(timer);
                reject(error);
              });
              child.once("exit", (code) => {
                clearTimeout(timer);
                if (code === 0) resolve();
                else reject(new Error(`Inert editor argument fixture exited ${code}`));
              });
            });
            // Observe rejection immediately if spawn fails before runtime resolves.
            void completion.catch(() => undefined);
            return child;
          },
        });
        const files = [
          "%AMBLE_EDITOR_ARGUMENT%",
          "repo & workspace",
          "caret ^ directory",
          "!literal!",
          "ordinary",
          "directory with spaces",
          "quoted directory",
        ].map((name) => path.join(root, name, "file.ts"));
        for (const file of files) {
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(file, "inert fixture");
        }
        const directory = path.dirname(files[5]!) + path.sep;
        // Surrounding quotes are an existing caller presentation convention;
        // a literal quote cannot occur in a valid Windows filename.
        const args = [...files.slice(0, 6), directory, `"${files[6]}"`];
        await runtime.spawnDetached({ command: shim, args });
        await completion;
        expect(JSON.parse(await readFile(output, "utf8"))).toEqual([
          ...files.slice(0, 6),
          directory,
          files[6],
        ]);
      } finally {
        await removeEditorFixture(root);
      }
    },
  );

  it("resolves command aliases and safely launches Windows command scripts", async () => {
    const records: SpawnRecord[] = [];
    const runtime = createEditorTargetRuntime({
      platform: "win32",
      env: {
        PATH: "C:/Program Files/Editors & Tools/bin",
        ELECTRON_RUN_AS_NODE: "1",
      },
      pathExists: (targetPath) => targetPath === "C:/Program Files/Editors & Tools/bin/code.cmd",
      spawn: recordSpawns(records),
    });

    const command = runtime.resolveCommand(["missing", "code"]);
    if (!command) throw new Error("Expected the editor command to resolve");
    await runtime.spawnDetached({
      command,
      args: ["C:/repo & workspace", "C:/repo/src/file & calculator.ts"],
    });

    expect(records).toEqual([
      {
        command: process.env.ComSpec ?? "cmd.exe",
        args: [
          "/d",
          "/v:off",
          "/s",
          "/c",
          '"%AMBLE_EDITOR_LAUNCH_COMMAND% %AMBLE_EDITOR_LAUNCH_ARG_0% %AMBLE_EDITOR_LAUNCH_ARG_1%"',
        ],
        options: {
          detached: true,
          env: {
            PATH: "C:/Program Files/Editors & Tools/bin",
            AMBLE_EDITOR_LAUNCH_COMMAND: '"C:/Program Files/Editors & Tools/bin/code.cmd"',
            AMBLE_EDITOR_LAUNCH_ARG_0: '"C:/repo & workspace"',
            AMBLE_EDITOR_LAUNCH_ARG_1: '"C:/repo/src/file & calculator.ts"',
          },
          shell: false,
          windowsVerbatimArguments: true,
          windowsHide: true,
          stdio: "ignore",
        },
        unrefed: true,
      },
    ]);
  });

  it("launches an explicitly selected macOS application bundle", async () => {
    const records: SpawnRecord[] = [];
    const runtime = createEditorTargetRuntime({
      platform: "darwin",
      env: {},
      homeDirectory: "/Users/me",
      // A version manager leaves Xcode.app as a symlink beside the real
      // bundles, so `open -a Xcode` finds no uniquely named application.
      pathExists: (targetPath) => targetPath === "/Applications/Xcode.app",
      spawn: (command, args, options) => {
        const record = { command, args, options, unrefed: false };
        records.push(record);
        const child = {
          once(event: "error" | "spawn", handler: (error?: Error) => void) {
            if (event === "spawn") queueMicrotask(() => handler());
            return child;
          },
          unref() {
            record.unrefed = true;
          },
        };
        return child;
      },
    });

    expect(runtime.hasMacApplication("Xcode")).toBe(true);
    const applicationPath = runtime.getMacApplicationBundle("Xcode");
    if (!applicationPath) throw new Error("Expected Xcode to resolve");
    await runtime.openMacApplication({
      applicationName: "Xcode",
      applicationPath,
      paths: ["/repo/App.xcworkspace"],
    });

    expect(records.map((record) => ({ command: record.command, args: record.args }))).toEqual([
      {
        command: "/usr/bin/open",
        args: ["-a", "/Applications/Xcode.app", "/repo/App.xcworkspace"],
      },
    ]);
  });

  it("uses LaunchServices application-name resolution by default", async () => {
    const records: SpawnRecord[] = [];
    const runtime = createEditorTargetRuntime({
      platform: "darwin",
      env: {},
      pathExists: (targetPath) => targetPath === "/Applications/Cursor.app",
      spawn: (command, args, options) => {
        const record = { command, args, options, unrefed: false };
        records.push(record);
        const child = {
          once(event: "error" | "spawn", handler: (error?: Error) => void) {
            if (event === "spawn") queueMicrotask(() => handler());
            return child;
          },
          unref() {
            record.unrefed = true;
          },
        };
        return child;
      },
    });

    await runtime.openMacApplication({ applicationName: "Cursor", paths: ["/repo"] });

    expect(records[0]?.args).toEqual(["-a", "Cursor", "/repo"]);
  });

  it("surfaces directory read errors", () => {
    const readError = new Error("Permission denied");
    const runtime = createEditorTargetRuntime({
      platform: "darwin",
      env: {},
      readDirectory: () => {
        throw readError;
      },
    });

    expect(() => runtime.listDirectory("/repo")).toThrow(readError);
  });

  it("strips AppImage runtime variables from detached Linux editor launches", async () => {
    const records: SpawnRecord[] = [];
    const appDir = "/tmp/.mount_Amble-editor";
    const callerEnv: NodeJS.ProcessEnv = {
      APPIMAGE: "/home/user/app/Amble-x86_64.AppImage",
      APPDIR: appDir,
      ARGV0: "/home/user/app/Amble-x86_64.AppImage",
      OWD: "/home/user",
      APPIMAGE_LIBRARY_PATH: `${appDir}/usr/lib`,
      PATH: `${appDir}:${appDir}/usr/sbin:/usr/local/bin:/usr/bin`,
      LD_LIBRARY_PATH: `${appDir}/usr/lib:/opt/lib`,
      XDG_DATA_DIRS: `${appDir}/usr/share:/usr/share`,
      GSETTINGS_SCHEMA_DIR: `${appDir}/usr/share/glib-2.0/schemas`,
      HOME: "/home/user",
    };
    const runtime = createEditorTargetRuntime({
      platform: "linux",
      env: callerEnv,
      pathExists: (targetPath) => targetPath === "/usr/local/bin/code",
      spawn: (command, args, options) => {
        const record = { command, args, options, unrefed: false };
        records.push(record);
        const child = {
          once(event: "error" | "spawn", handler: (error?: Error) => void) {
            if (event === "spawn") queueMicrotask(() => handler());
            return child;
          },
          unref() {
            record.unrefed = true;
          },
        };
        return child;
      },
    });

    await runtime.spawnDetached({
      command: "/usr/local/bin/code",
      args: ["/repo"],
    });

    const childEnv = records[0]?.options.env ?? {};
    expect("APPIMAGE" in childEnv).toBe(false);
    expect("APPDIR" in childEnv).toBe(false);
    expect("ARGV0" in childEnv).toBe(false);
    expect("OWD" in childEnv).toBe(false);
    expect("APPIMAGE_LIBRARY_PATH" in childEnv).toBe(false);
    expect(childEnv.PATH).toBe("/usr/local/bin:/usr/bin");
    expect(childEnv.LD_LIBRARY_PATH).toBe("/opt/lib");
    expect(childEnv.XDG_DATA_DIRS).toBe("/usr/share");
    expect("GSETTINGS_SCHEMA_DIR" in childEnv).toBe(false);
    expect(childEnv.HOME).toBe("/home/user");
    expect(callerEnv.APPIMAGE).toBe("/home/user/app/Amble-x86_64.AppImage");
  });

  it.each([
    ["system", "/var/lib/flatpak/exports/bin/dev.zed.Zed"],
    ["user", "/home/dev/.local/share/flatpak/exports/bin/dev.zed.Zed"],
  ])("finds and opens Zed from a %s Flatpak install on Linux", async (_scope, flatpakExport) => {
    const records: SpawnRecord[] = [];
    const existingPaths = new Set([flatpakExport, "/repo", "/repo/src/app.ts"]);
    const runtime = createEditorTargetRuntime({
      platform: "linux",
      env: { PATH: "/usr/local/bin:/usr/bin:/bin" },
      homeDirectory: "/home/dev",
      pathExists: (targetPath) => existingPaths.has(targetPath),
      spawn: recordSpawns(records),
      loadIcon: async (fileName) => ({ kind: "image", dataUrl: fileName }),
    });

    const targets = await listAvailableEditorTargets(runtime, [zedTarget]);
    expect(targets.map((target) => target.id)).toEqual(["zed"]);

    await openEditorTarget(
      { editorId: "zed", workspacePath: "/repo", filePath: "/repo/src/app.ts", line: 3 },
      runtime,
      [zedTarget],
    );
    expect(records.map(({ command, args }) => ({ command, args }))).toEqual([
      { command: flatpakExport, args: ["/repo", "/repo/src/app.ts:3"] },
    ]);
  });
});
