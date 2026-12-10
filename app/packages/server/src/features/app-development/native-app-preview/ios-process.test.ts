import { describe, expect, it, vi } from "vitest";
import { createSystemIosPreviewProcessOwner, IosProcessError } from "./ios-process.js";

const base = { cwd: "/tmp", platform: "darwin" as NodeJS.Platform };
const result = { exitCode: 0, stdout: "ok", stderr: "" };
function owner(run = vi.fn(async () => result)) {
  return { owner: createSystemIosPreviewProcessOwner({ ...base, run }), run };
}

describe("system iOS process owner", () => {
  it("observes project build bytes but never the settings JSON probe", async () => {
    const onBuildOutput = vi.fn();
    const step = vi.fn();
    const run = vi.fn(async () => result);
    const processOwner = createSystemIosPreviewProcessOwner({
      ...base,
      run,
      onBuildOutput,
      observations: { step, runtime: vi.fn(), runtimeState: vi.fn() },
    });
    const process = await processOwner.start("xcodebuild", ["build"], { cwd: "/tmp", env: {} });
    await process.wait({ signal: new AbortController().signal, timeoutMs: 1000 });
    expect(run.mock.calls[0]?.[2]).toMatchObject({ onOutput: onBuildOutput });
    await processOwner.run("xcodebuild", ["-showBuildSettings", "-json"], {
      cwd: "/tmp",
      env: {},
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    expect(run.mock.calls[1]?.[2]).not.toHaveProperty("onOutput");
    expect(step.mock.calls.map(([event]) => event)).toEqual([
      { step: "build", phase: "started" },
      { step: "build", phase: "succeeded" },
    ]);
  });
  it("starts lazily and shares one wait", async () => {
    const f = owner();
    const p = await f.owner.start("xcodebuild", ["build"], { cwd: "/tmp", env: { A: "1" } });
    const signal = new AbortController().signal;
    const a = p.wait({ signal, timeoutMs: 1000 });
    const b = p.wait({ signal, timeoutMs: 1000 });
    expect(a).toBe(b);
    await a;
    expect(f.run).toHaveBeenCalledTimes(1);
  });
  it("snapshots args and environment", async () => {
    const f = owner();
    const args = ["build"];
    const env = { A: "1" };
    const p = await f.owner.start("xcodebuild", args, { cwd: "/tmp", env });
    args[0] = "evil";
    env.A = "evil";
    await p.wait({ signal: new AbortController().signal, timeoutMs: 1000 });
    expect(f.run.mock.calls[0]![1]).toEqual(["build"]);
    expect(f.run.mock.calls[0]![2].env.A).toBe("1");
  });
  it("rejects non-Mac and non-xcodebuild", async () => {
    expect(() =>
      createSystemIosPreviewProcessOwner({ cwd: "/tmp", platform: "linux" }),
    ).toThrowError(IosProcessError);
    const f = owner();
    await expect(f.owner.start("sh", [], { cwd: "/tmp", env: {} })).rejects.toMatchObject({
      code: "IOS_PROCESS_INVALID",
    });
  });
  it("denies aborted wait without running", async () => {
    const f = owner();
    const p = await f.owner.start("xcodebuild", [], { cwd: "/tmp", env: {} });
    const c = new AbortController();
    c.abort();
    await expect(p.wait({ signal: c.signal, timeoutMs: 1000 })).rejects.toMatchObject({
      code: "IOS_PROCESS_CANCELED",
    });
    expect(f.run).not.toHaveBeenCalled();
  });
  it("terminates and awaits a running command", async () => {
    let rejectRun!: (error: Error) => void;
    const f = owner(
      vi.fn(
        () =>
          new Promise<never>((_, reject) => {
            rejectRun = reject;
          }),
      ),
    );
    const p = await f.owner.start("xcodebuild", [], { cwd: "/tmp", env: {} });
    const waiting = p.wait({ signal: new AbortController().signal, timeoutMs: 1000 });
    await Promise.resolve();
    const stopping = p.terminate();
    rejectRun(Object.assign(new Error(), { code: "NATIVE_COMMAND_CANCELLED" }));
    await stopping;
    await expect(waiting).rejects.toBeInstanceOf(IosProcessError);
  });
});

describe("watch-only declaration check", () => {
  const options = { cwd: "/tmp", env: {}, signal: new AbortController().signal, timeoutMs: 1000 };
  const read = ["-extract", "WKWatchOnly", "raw", "-o", "-", "/tmp/Probe.app/Info.plist"];
  it("reads the built Watch app's declaration", async () => {
    const f = owner();
    await expect(f.owner.run("plutil", read, options)).resolves.toMatchObject({ exitCode: 0 });
  });
  it("refuses every other plutil call", async () => {
    const f = owner();
    for (const args of [
      ["-p", read[5]!],
      [...read, "x"],
      [...read.slice(0, 5), "/etc/hosts"],
    ])
      await expect(f.owner.run("plutil", args, options)).rejects.toBeInstanceOf(IosProcessError);
    expect(f.run).not.toHaveBeenCalled();
  });
});
