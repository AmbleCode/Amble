import { afterEach, expect, it } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { RECORDING_SCRIPT } from "./recording-script";
const roots: string[] = [];
const id = "a".repeat(32);
function project() {
  const root = mkdtempSync(join(tmpdir(), "amble-recording-unit-"));
  roots.push(root);
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      scripts: { test: "playwright test" },
      devDependencies: { "@playwright/test": "1.58.2" },
    }),
  );
  const pkg = join(root, "node_modules/@playwright/test");
  mkdirSync(pkg, { recursive: true });
  writeFileSync(
    join(pkg, "package.json"),
    JSON.stringify({ name: "@playwright/test", exports: { "./cli": "./cli.cjs" } }),
  );
  // Adapter boundary only. This test does not claim to record a real browser.
  writeFileSync(
    join(pkg, "cli.cjs"),
    `const fs=require('node:fs'); const args=process.argv.slice(2); fs.writeFileSync('cli-args.json',JSON.stringify(args)); fs.writeFileSync(args[args.indexOf('--output')+1],"// generated test\\n");`,
  );
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (
      dirname(resolve(root)) !== resolve(tmpdir()) ||
      !basename(root).startsWith("amble-recording-unit-")
    )
      throw new Error("unsafe cleanup");
    rmSync(root, { recursive: true, force: true });
  }
});
it("invokes installed codegen with argument arrays, publishes bounded source, and never overwrites a recording", () => {
  const cwd = project();
  const completed = spawnSync(
    process.execPath,
    ["-e", RECORDING_SCRIPT, id, "http://localhost:3000/path?q=a%26b"],
    { cwd, encoding: "utf8", timeout: 10000 },
  );
  expect(completed.status, completed.stderr).toBe(0);
  const args = JSON.parse(readFileSync(join(cwd, "cli-args.json"), "utf8"));
  expect(args).toContain("--target=playwright-test");
  expect(args.at(-1)).toBe("http://localhost:3000/path?q=a%26b");
  const source = join(cwd, `.amble/recorded-checks/${id}/recording.spec.ts`);
  expect(readFileSync(source, "utf8")).toContain("generated test");
  const again = spawnSync(process.execPath, ["-e", RECORDING_SCRIPT, id, "http://localhost:3000"], {
    cwd,
    encoding: "utf8",
    timeout: 10000,
  });
  expect(again.status).not.toBe(0);
  expect(readFileSync(source, "utf8")).toContain("generated test");
});
it("denies external URLs and pre-existing symlinked output parents without launching codegen", () => {
  const cwd = project();
  const external = spawnSync(
    process.execPath,
    ["-e", RECORDING_SCRIPT, id, "https://example.com"],
    { cwd, encoding: "utf8", timeout: 10000 },
  );
  expect(external.status).not.toBe(0);
  expect(existsSync(join(cwd, "cli-args.json"))).toBe(false);
  const outside = project();
  symlinkSync(outside, join(cwd, ".amble"), process.platform === "win32" ? "junction" : "dir");
  const linked = spawnSync(
    process.execPath,
    ["-e", RECORDING_SCRIPT, id, "http://localhost:3000"],
    { cwd, encoding: "utf8", timeout: 10000 },
  );
  expect(linked.status).not.toBe(0);
  expect(existsSync(join(cwd, "cli-args.json"))).toBe(false);
});
