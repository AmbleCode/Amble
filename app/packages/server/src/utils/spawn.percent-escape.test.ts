// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { execCommand } from "./spawn.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    removeTempDirSync(dir);
  }
});

function writeEchoArgScript(): string {
  const dir = createTempDirSync("paseo-percent-escape-", { cleanup: "manual" });
  tempDirs.push(dir);
  const scriptPath = path.join(dir, "echo-arg.js");
  writeFileSync(scriptPath, "process.stdout.write(process.argv[2] ?? '');\n");
  return scriptPath;
}

// Use the bare command name "node" (no extension, no path separator), the way callers name
// tools, so the launch goes through the Windows PATH lookup before it starts.
const COMMAND = "node";

describe("spawn argument escaping for % characters", () => {
  test("delivers a git for-each-ref --format atom to the child verbatim", async () => {
    const scriptPath = writeEchoArgScript();
    const formatArg = "--format=%(refname)%09%(committerdate:unix)";

    const { stdout } = await execCommand(COMMAND, [scriptPath, formatArg]);

    expect(stdout).toBe(formatArg);
  });

  test("delivers a bare percent-prefixed token to the child verbatim", async () => {
    const scriptPath = writeEchoArgScript();
    const arg = "%(refname)";

    const { stdout } = await execCommand(COMMAND, [scriptPath, arg]);

    expect(stdout).toBe(arg);
  });
});
