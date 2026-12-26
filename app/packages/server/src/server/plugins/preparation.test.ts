// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { chmod, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { runPluginBuild } from "./preparation.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

describe("runPluginBuild", () => {
  const directories: string[] = [];

  afterEach(async () => {
    await Promise.all(directories.splice(0).map((dir) => removeTempDir(dir)));
  });

  it("executes build commands in the target directory", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const logger = createTestLogger();

    await runPluginBuild(
      directory,
      [
        [process.execPath, "-e", 'require("node:fs").writeFileSync("step1.txt", process.cwd());'],
        [
          process.execPath,
          "-e",
          'require("node:fs").writeFileSync("step2.txt", process.argv[1]);',
          "step2-arg",
        ],
      ],
      logger,
    );

    const step1 = await readFile(path.join(directory, "step1.txt"), "utf8");
    const step2 = await readFile(path.join(directory, "step2.txt"), "utf8");

    expect(await realpath(step1)).toBe(await realpath(directory));
    expect(step2).toBe("step2-arg");
  });

  it.runIf(process.platform === "win32")(
    "executes explicitly requested Windows command scripts",
    async () => {
      const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
      directories.push(directory);
      const logger = createTestLogger();
      const scriptPath = path.join(directory, "build.cmd");
      await writeFile(scriptPath, "@echo off\r\necho %1> result.txt\r\n");

      const shell = path.join(process.env.SystemRoot ?? "C:/Windows", "System32", "cmd.exe");
      await runPluginBuild(
        directory,
        [[shell, "/d", "/c", scriptPath, "windows-build-ok"]],
        logger,
      );

      const result = await readFile(path.join(directory, "result.txt"), "utf8");
      expect(result.trim()).toBe("windows-build-ok");
    },
  );

  it.runIf(process.platform === "win32")(
    "rejects implicit execution of an unknown Windows script",
    async () => {
      const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
      directories.push(directory);
      const scriptPath = path.join(directory, "build.cmd");
      await writeFile(scriptPath, "@echo off\r\necho unexpected> result.txt\r\n");

      await expect(runPluginBuild(directory, [[scriptPath]], createTestLogger())).rejects.toThrow(
        "Unsupported Windows command script",
      );
      await expect(readFile(path.join(directory, "result.txt"), "utf8")).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );

  it.runIf(process.platform === "win32")(
    "runs a standard command shim as the program it forwards to, with its arguments intact",
    async () => {
      const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
      directories.push(directory);
      const tool = path.join(directory, "node_modules", "tool", "bin");
      await mkdir(tool, { recursive: true });
      await writeFile(
        path.join(tool, "tool.js"),
        'require("node:fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(2)));\n',
      );
      // The form npm, pnpm and yarn write for a package's command.
      await writeFile(
        path.join(directory, "tool.cmd"),
        [
          "@ECHO off",
          "GOTO start",
          ":find_dp0",
          "SET dp0=%~dp0",
          "EXIT /b",
          ":start",
          "SETLOCAL",
          "CALL :find_dp0",
          "",
          'IF EXIST "%dp0%\\node.exe" (',
          '  SET "_prog=%dp0%\\node.exe"',
          ") ELSE (",
          '  SET "_prog=node"',
          "  SET PATHEXT=%PATHEXT:;.JS;=;%",
          ")",
          "",
          'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\tool\\bin\\tool.js" %*',
          "",
        ].join("\r\n"),
      );
      const awkward = ["two words", "a&echo injected>injected.txt", "%PATH%", 'quote"d'];

      await runPluginBuild(
        directory,
        [[path.join(directory, "tool.cmd"), ...awkward]],
        createTestLogger(),
      );

      expect(JSON.parse(await readFile(path.join(directory, "args.json"), "utf8"))).toEqual(
        awkward,
      );
      await expect(readFile(path.join(directory, "injected.txt"), "utf8")).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );

  it.runIf(process.platform === "win32")(
    "executes bare Windows command scripts resolved through PATH",
    async () => {
      const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
      directories.push(directory);
      const logger = createTestLogger();

      await runPluginBuild(directory, [["npm", "init", "-y"]], logger);

      const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
      expect(manifest.name).toBe(path.basename(directory).toLowerCase());
    },
  );

  it("passes arguments unchanged to a native executable", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const logger = createTestLogger();

    await runPluginBuild(
      directory,
      [
        [
          process.execPath,
          "-e",
          'require("node:fs").writeFileSync("args.txt", process.argv[1]);',
          "a & b (c) !",
        ],
      ],
      logger,
    );

    const args = await readFile(path.join(directory, "args.txt"), "utf8");
    expect(args).toBe("a & b (c) !");
  });

  it.runIf(process.platform !== "win32")("executes POSIX shell scripts", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const logger = createTestLogger();
    const scriptPath = path.join(directory, "build.sh");
    await writeFile(scriptPath, '#!/bin/sh\necho "$1" > result.txt\n');
    await chmod(scriptPath, 0o755);

    await runPluginBuild(directory, [[scriptPath, "posix-build-ok"]], logger);

    const result = await readFile(path.join(directory, "result.txt"), "utf8");
    expect(result.trim()).toBe("posix-build-ok");
  });

  it("throws when a build command exits with a non-zero code", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const logger = createTestLogger();

    await expect(
      runPluginBuild(
        directory,
        [[process.execPath, "-e", "console.error('build failed'); process.exit(2);"]],
        logger,
      ),
    ).rejects.toThrow(/Plugin build command failed \(exit 2\)/);
  });

  it("forwards build progress and output from the worker to the caller's logger", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const records: Array<{ msg: string; output?: string }> = [];
    const logger = pino(
      new Writable({
        write(chunk, _encoding, callback) {
          records.push(JSON.parse(chunk.toString()));
          callback();
        },
      }),
    );
    await runPluginBuild(
      directory,
      [[process.execPath, "-e", 'console.log("prepared"); console.error("diagnostic");']],
      logger,
    );
    expect(records).toMatchObject([
      { msg: "Running plugin build command" },
      { msg: "Plugin build stdout", output: "prepared\n" },
      { msg: "Plugin build stderr", output: expect.stringContaining("diagnostic\n") },
    ]);
  });

  it("uses the caller's current environment across consecutive builds", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const previous = process.env.PASEO_PLUGIN_TEST_BUILD_VALUE;
    const command = [
      process.execPath,
      "-e",
      'require("node:fs").writeFileSync(process.argv[1], process.env.PASEO_PLUGIN_TEST_BUILD_VALUE);',
    ];
    try {
      process.env.PASEO_PLUGIN_TEST_BUILD_VALUE = "first";
      await runPluginBuild(directory, [[...command, "first.txt"]], createTestLogger());
      process.env.PASEO_PLUGIN_TEST_BUILD_VALUE = "second";
      await runPluginBuild(directory, [[...command, "second.txt"]], createTestLogger());
      expect(await readFile(path.join(directory, "first.txt"), "utf8")).toBe("first");
      expect(await readFile(path.join(directory, "second.txt"), "utf8")).toBe("second");
    } finally {
      if (previous === undefined) delete process.env.PASEO_PLUGIN_TEST_BUILD_VALUE;
      else process.env.PASEO_PLUGIN_TEST_BUILD_VALUE = previous;
    }
  });

  it("handles empty or undefined build commands gracefully", async () => {
    const directory = await createTempDir("paseo-plugin-build-", { cleanup: "manual" });
    directories.push(directory);
    const logger = createTestLogger();

    await expect(runPluginBuild(directory, undefined, logger)).resolves.toBeUndefined();
    await expect(runPluginBuild(directory, [], logger)).resolves.toBeUndefined();
  });
});
