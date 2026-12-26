// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  buildStringCommandShellInvocation,
  createStringCommandShellEnv,
} from "./string-command-shell.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

function hasSystemBash(): boolean {
  const result = spawnSync("/bin/bash", ["-c", "true"], { stdio: "ignore" });
  return !result.error && result.status === 0;
}

describe("buildStringCommandShellInvocation", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const tempDir of tempDirs) {
      removeTempDirSync(tempDir);
    }
    tempDirs.length = 0;
  });

  it("uses bash script semantics on unix platforms", () => {
    expect(
      buildStringCommandShellInvocation({
        command: 'echo "hello"',
        platform: "darwin",
      }),
    ).toEqual({
      shell: "bash",
      args: ["-c", 'echo "hello"'],
    });
  });

  it.skipIf(process.platform === "win32" || !hasSystemBash())(
    "preserves the supplied PATH when login profiles rewrite it",
    () => {
      const home = createTempDirSync("paseo-shell-home-", { cleanup: "manual" });
      tempDirs.push(home);
      const binDir = join(home, "bin");
      mkdirSync(binDir);

      const shimPath = join(binDir, "paseo-shim");
      writeFileSync(shimPath, "#!/bin/sh\nprintf 'shim:%s\\n' \"$1\"\n");
      chmodSync(shimPath, 0o755);
      writeFileSync(join(home, ".bash_profile"), "export PATH=/usr/bin:/bin\n");
      const bashEnvPath = join(home, "bash-env");
      writeFileSync(bashEnvPath, "export PATH=/usr/bin:/bin\n");

      const invocation = buildStringCommandShellInvocation({
        command: "command -v paseo-shim >/dev/null && paseo-shim ok",
      });
      const env: NodeJS.ProcessEnv = {
        HOME: ".",
        PATH: `bin${delimiter}/usr/bin${delimiter}/bin`,
        BASH_ENV: "bash-env",
      };

      expect(invocation.shell).toBe("bash");
      const stdout = execFileSync("/bin/bash", invocation.args, {
        encoding: "utf8",
        cwd: home,
        env: createStringCommandShellEnv(env),
      });

      expect(stdout.trim()).toBe("shim:ok");
    },
  );

  it("uses powershell command semantics on windows by default", () => {
    expect(
      buildStringCommandShellInvocation({
        command: "Write-Output 'hello'",
        platform: "win32",
      }),
    ).toEqual({
      shell: "powershell",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Write-Output 'hello'",
      ],
    });
  });

  it("can preserve cmd command semantics on windows", () => {
    expect(
      buildStringCommandShellInvocation({
        command: "echo %TEMP% && echo ok",
        platform: "win32",
        windowsShell: "cmd",
      }),
    ).toEqual({
      shell: "cmd.exe",
      args: ["/c", "echo %TEMP% && echo ok"],
    });
  });
});
