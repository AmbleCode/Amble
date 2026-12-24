import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WindowsProjectProcess, projectJobHelperPath } from "./project-process.js";

const TARGET = `
const { spawn } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
writeFileSync(process.env.REPORT, JSON.stringify({ leader: process.pid, descendant: descendant.pid }));
setInterval(() => {}, 1000);
`;

const helper = projectJobHelperPath();
const unavailable =
  process.platform !== "win32" || !existsSync(helper)
    ? `Windows owned-process helper unavailable (${process.platform}, helper=${helper})`
    : false;

test(
  "real owned piped input handles more than 64KiB of completed sequential writes",
  { skip: unavailable, timeout: 15_000 },
  async () => {
    const workdir = mkdtempSync(join(tmpdir(), "project-job-piped-"));
    const target = join(workdir, "target.cjs");
    writeFileSync(
      target,
      'process.stdin.on("data", chunk => process.stdout.write(String(chunk.length) + "\\n"));',
    );
    const child = new WindowsProjectProcess(process.execPath, [target], {
      cwd: workdir,
      env: { ...process.env },
      stdio: "pipe",
    });
    const failed = new Promise<never>((_resolve, reject) => child.once("error", reject));
    void failed.catch(() => undefined);
    try {
      await Promise.race([once(child, "spawn"), failed]);
      for (let index = 0; index < 12; index++) {
        const echoed = once(child.stdout, "data");
        child.stdin!.write(Buffer.alloc(8192, index));
        await Promise.race([echoed, failed]);
      }
      child.stdin!.end();
      await child.stop();
      assert.equal(child.stdin!.destroyed, true);
    } finally {
      await child.stop().catch(() => undefined);
      assert(workdir.startsWith(join(tmpdir(), "project-job-piped-")));
      rmSync(workdir, { recursive: true, force: true });
    }
  },
);

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForReport(path: string): Promise<{ leader: number; descendant: number }> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  throw new Error("target did not report its process tree");
}

test(
  "preserves quoted arguments through the real Windows owned-process helper",
  { skip: unavailable },
  async () => {
    const workdir = mkdtempSync(join(tmpdir(), "project-job-argv-"));
    const report = join(workdir, "report.json");
    const target = join(workdir, "target.cjs");
    const args = ["", "two words", 'a"b', 'a\\"b', "space \\"];
    writeFileSync(
      target,
      `require("node:fs").writeFileSync(process.env.REPORT, JSON.stringify({leader:process.pid,descendant:process.pid,args:process.argv.slice(2)}));setInterval(()=>{},1000);`,
    );
    const child = new WindowsProjectProcess(process.execPath, [target, ...args], {
      cwd: workdir,
      env: { ...process.env, REPORT: report },
    });
    child.on("error", () => {});
    try {
      await new Promise<void>((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
      await waitForReport(report);
      assert.deepEqual(JSON.parse(readFileSync(report, "utf8")).args, args);
    } finally {
      await child.stop();
      rmSync(workdir, { recursive: true, force: true });
    }
  },
);

test(
  "kills the whole job at creation-time ownership on authenticated stop",
  { skip: unavailable },
  async () => {
    const workdir = mkdtempSync(join(tmpdir(), "project-job-host-"));
    const report = join(workdir, "report.json");
    const target = join(workdir, "target.cjs");
    writeFileSync(target, TARGET);
    const child = new WindowsProjectProcess(process.execPath, [target], {
      cwd: workdir,
      env: { ...process.env, REPORT: report },
    });
    child.on("error", () => {});
    try {
      await new Promise<void>((resolve) => child.once("spawn", () => resolve()));
      const tree = await waitForReport(report);
      assert.equal(typeof tree.leader, "number");
      assert.equal(typeof tree.descendant, "number");
      assert.equal(isRunning(tree.descendant), true);
      await child.stop();
      const deadline = Date.now() + 3_000;
      while (Date.now() < deadline && isRunning(tree.descendant))
        await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(isRunning(tree.descendant), false, "descendant survived job cleanup");
      assert.equal(isRunning(tree.leader), false, "leader survived job cleanup");
    } finally {
      await child.stop().catch(() => undefined);
      rmSync(workdir, { recursive: true, force: true });
    }
  },
);

test(
  "an abruptly terminated engine leader keeps descendants owned until job cleanup",
  { skip: unavailable },
  async () => {
    const workdir = mkdtempSync(join(tmpdir(), "project-job-crash-"));
    const report = join(workdir, "report.json");
    const target = join(workdir, "target.cjs");
    // Detached from Node's own child job, while still contained by the outer Amble job.
    writeFileSync(
      target,
      TARGET.replace('{ stdio: "ignore" }', '{ stdio: "ignore", detached: true }'),
    );
    const child = new WindowsProjectProcess(process.execPath, [target], {
      cwd: workdir,
      env: { ...process.env, REPORT: report },
    });
    child.on("error", () => {});
    try {
      const tree = await waitForReport(report);
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      process.kill(tree.leader, "SIGKILL");
      await exited;
      assert.equal(isRunning(tree.descendant), true, "fixture must leave a surviving descendant");
      await child.stop();
      assert.equal(isRunning(tree.descendant), false, "descendant survived confirmed job cleanup");
    } finally {
      await child.stop().catch(() => undefined);
      assert(workdir.startsWith(join(tmpdir(), "project-job-crash-")));
      rmSync(workdir, { recursive: true, force: true });
    }
  },
);
