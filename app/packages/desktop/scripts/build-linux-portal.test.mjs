import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { runInNewContext } from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("non-Linux hosts fail before creating output or invoking tools", () => {
  const source = readFileSync(path.join(__dirname, "build-linux-portal.cjs"), "utf8");
  for (const platform of ["win32", "darwin"]) {
    const calls = [];
    const unavailable = (name) => () => {
      calls.push(name);
      throw new Error("unexpected build operation");
    };
    const module = { exports: {} };
    const requireMock = (name) => {
      if (name === "node:path") return path;
      if (name === "node:child_process") return { execFileSync: unavailable("execFileSync") };
      if (name === "node:fs")
        return Object.fromEntries(
          ["copyFileSync", "chmodSync", "mkdirSync", "statSync"].map((key) => [
            key,
            unavailable(key),
          ]),
        );
      throw new Error("unexpected dependency");
    };
    runInNewContext(source, {
      require: requireMock,
      module,
      __dirname,
      process: { platform, arch: "x64" },
    });
    assert.throws(() => module.exports.buildLinuxPortal("x64"), /native Linux build host/);
    assert.deepEqual(calls, []);
  }
});
