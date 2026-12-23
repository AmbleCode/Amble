import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sourceLoaderExecArgv } from "./source-loader.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const dirs: string[] = [];
const tempDir = () => {
  const dir = createTempDirSync("paseo-local-daemon-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

describe("sourceLoaderExecArgv", () => {
  it("runs a TypeScript entry from a directory that has no node_modules", () => {
    const entry = path.join(tempDir(), "entry.ts");
    writeFileSync(entry, "const ok: string = 'started';\nconsole.log(ok);\n");

    const result = spawnSync(process.execPath, [...sourceLoaderExecArgv(entry), entry], {
      cwd: tempDir(),
      encoding: "utf8",
    });

    expect(result.stderr).toBe("");
    expect(result.stdout.trim()).toBe("started");
  });

  it("passes a built entry through unchanged", () => {
    expect(sourceLoaderExecArgv("/x/supervisor-entrypoint.js")).toEqual([]);
  });
});
