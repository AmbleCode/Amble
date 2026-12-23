import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createNodeExec } from "./node-exec.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

/** Installs a fake command-line tool in the folder the platform's package managers use. */
function install(name: string): Record<string, string> {
  const root = createTempDirSync("amble-pm-", { cleanup: "manual" });
  dirs.push(root);
  if (process.platform === "win32") {
    const bin = path.join(root, "npm");
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, `${name}.js`), `console.log("${name} 9.9.9");\n`);
    writeFileSync(
      path.join(bin, `${name}.cmd`),
      `@ECHO off\r\n"%_prog%"  "%dp0%\\${name}.js" %*\r\n`,
    );
    return { APPDATA: root, PATH: path.dirname(process.execPath) };
  }
  const bin = path.join(root, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  const file = path.join(bin, name);
  writeFileSync(file, `#!/bin/sh\necho "${name} 9.9.9"\n`);
  chmodSync(file, 0o755);
  return { HOME: root, PATH: "/usr/bin:/bin" };
}

describe("createNodeExec", () => {
  it.each(["op", "bw"])("finds %s outside the host's PATH", async (name) => {
    const env = install(name);
    const result = await createNodeExec()(name, ["--version"], { env, timeoutMs: 8000 });
    expect(result).toEqual({ stdout: `${name} 9.9.9\n`, exitCode: 0 });
  });

  // The service tells "not installed" from "not answering" by this code.
  it("rejects a tool that is not installed with ENOENT", async () => {
    await expect(
      createNodeExec()("amble-no-such-tool", ["--version"], { timeoutMs: 8000 }),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
