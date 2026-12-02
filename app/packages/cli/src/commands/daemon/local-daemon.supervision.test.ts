import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  launchLocalDaemon,
  rejectRemovedLaunchFlags,
  resolveServerRunnerFromDir,
} from "./local-daemon.js";

const mocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@getpaseo/server/daemon-control", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/server/daemon-control")>()),
  startDaemonInstance: mocks.start,
}));

let testHome: string;
beforeEach(async () => {
  vi.clearAllMocks();
  testHome = await mkdtemp(path.join(os.tmpdir(), "amble-cli-supervision-"));
  mocks.start.mockResolvedValue({ instance: { pid: 4242, listen: "fixture-ipc" }, spawned: true });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(testHome, { recursive: true, force: true });
});

describe("local daemon launch supervision", () => {
  test.each(["@getpaseo/server", "@amblecode/server"])(
    "resolves the compiled supervisor for the installed %s package",
    async (name) => {
      const runner = path.join(testHome, "dist", "scripts", "supervisor-entrypoint.js");
      await mkdir(path.dirname(runner), { recursive: true });
      await writeFile(path.join(testHome, "package.json"), JSON.stringify({ name }));
      await writeFile(runner, "");
      expect(resolveServerRunnerFromDir(testHome)).toBe(runner);
    },
  );

  test("retains the workspace source supervisor and rejects unrelated package identities", async () => {
    await writeFile(
      path.join(testHome, "package.json"),
      JSON.stringify({ name: "@getpaseo/server" }),
    );
    expect(resolveServerRunnerFromDir(testHome)).toBe(
      path.join(testHome, "scripts", "supervisor-entrypoint.ts"),
    );
    await writeFile(path.join(testHome, "package.json"), JSON.stringify({ name: "other-server" }));
    expect(resolveServerRunnerFromDir(testHome)).toBeNull();
  });

  test.each([false, true])(
    "launches the supervisor entrypoint in the selected mode (foreground=%s)",
    async (foreground) => {
      const beforeInterrupt = process.listenerCount("SIGINT");
      const beforeTerminate = process.listenerCount("SIGTERM");
      const result = await launchLocalDaemon({ home: testHome, timeoutMs: 1234, foreground });
      expect(result.instance.pid).toBe(4242);
      expect(mocks.start).toHaveBeenCalledOnce();
      const launch = mocks.start.mock.calls[0]?.[0];
      expect(launch).toMatchObject({
        home: testHome,
        command: process.execPath,
        mode: foreground ? "deployment" : "managed",
        foreground,
        timeoutMs: 1234,
      });
      expect(launch.args.join(" ")).toContain("supervisor-entrypoint");
      expect(launch.args.join(" ")).not.toMatch(/daemon-worker|server[/\\]index/);
      expect(launch.signal.aborted).toBe(false);
      expect(process.listenerCount("SIGINT")).toBe(beforeInterrupt);
      expect(process.listenerCount("SIGTERM")).toBe(beforeTerminate);
    },
  );

  test("launch failure restores signal listeners and preserves the failure", async () => {
    const beforeInterrupt = process.listenerCount("SIGINT");
    const beforeTerminate = process.listenerCount("SIGTERM");
    const failure = new Error("fixture launch failed");
    mocks.start.mockRejectedValueOnce(failure);
    await expect(launchLocalDaemon({ home: testHome })).rejects.toBe(failure);
    expect(process.listenerCount("SIGINT")).toBe(beforeInterrupt);
    expect(process.listenerCount("SIGTERM")).toBe(beforeTerminate);
  });

  test.each(["--relay-use-tls", "--web-ui", "--no-web-ui"])(
    "removed launch override %s is rejected before dispatch and points to persistent configuration",
    async (flag) => {
      const action = vi.fn();
      const command = rejectRemovedLaunchFlags(new Command("start")).action(action);
      await expect(command.parseAsync([flag], { from: "user" })).rejects.toMatchObject({
        code: "REMOVED_LAUNCH_OPTION",
      });
      expect(action).not.toHaveBeenCalled();
    },
  );
});
