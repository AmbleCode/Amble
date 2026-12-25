import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdirSync } from "node:fs";
import { realpath, rm, stat } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPrivateReplayProbe, privateProbeEnvironment } from "./probe.js";
import type { ServerReplayFacade } from "./public-contracts.js";
import type { DesktopReplayRuntimeCandidate } from "./owner.js";

const roots: string[] = [];
const originalElectron = Object.getOwnPropertyDescriptor(process.versions, "electron");
beforeEach(() =>
  Object.defineProperty(process.versions, "electron", {
    value: "test-electron",
    configurable: true,
  }),
);
afterEach(async () => {
  if (originalElectron) Object.defineProperty(process.versions, "electron", originalElectron);
  else Reflect.deleteProperty(process.versions, "electron");
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const executable = await realpath(process.execPath);
  const artifact = (name: string) => ({ path: path.resolve(name), sha256: "a".repeat(64) });
  const candidate: DesktopReplayRuntimeCandidate = {
    kind: "electron",
    executable: { ...artifact("exe"), path: executable },
    runner: artifact("runner.js"),
    entry: artifact("editor.js"),
    fuseRunAsNode: "enabled",
  };
  const child = Object.assign(new EventEmitter(), {
    exitCode: null,
    signalCode: null,
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    stop: vi.fn(async (): Promise<void> => {}),
  });
  const facade: ServerReplayFacade = {
    replayArtifactHash: vi.fn(),
    replayRuntimeIdentity: vi.fn(),
    projectJobHelperPath: vi.fn(),
    ensurePrivateDirectory: (dir) => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    },
    createExternalCommandProcessEnv: (_command, base, ...overlays) => {
      const merged = Object.assign({}, base, ...overlays);
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(merged))
        if (typeof value === "string" && key !== "ELECTRON_RUN_AS_NODE") env[key] = value;
      return env;
    },
    buildSelfNodeCommand: (args, overlay) => {
      const merged = { ...process.env, ...overlay };
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(merged))
        if (typeof value === "string") env[key] = value;
      return { command: executable, args, env };
    },
    spawnOwnedPipedProcess: vi.fn((_command, _args, options) => {
      roots.push(options.cwd);
      return child;
    }),
  };
  const probeEntry = path.resolve("probe-entry.js");
  const identity = "b".repeat(64);
  const complete = (mutate?: (value: Record<string, unknown>) => void, waitForStop = false) => {
    child.stdin.once("data", (bytes: Buffer) => {
      const envelope = JSON.parse(bytes.toString()) as { identity: string; nonce: string };
      const value: Record<string, unknown> = {
        ...envelope,
        execPath: executable,
        node: process.versions.node,
        electron: process.versions.electron,
        processType: null,
        selfFlag: "1",
        externalFlag: null,
        editorLoaded: true,
      };
      // editorHash is an input pin, not part of the output receipt.
      Reflect.deleteProperty(value, "editorHash");
      mutate?.(value);
      queueMicrotask(() => {
        const close = () => {
          child.stdout.end(JSON.stringify(value));
          child.stderr.end();
          child.emit("close", 0);
        };
        if (waitForStop)
          child.stop.mockImplementation(async () => {
            close();
          });
        else close();
        child.emit("exit", 0);
      });
    });
  };
  return {
    child,
    candidate,
    facade,
    identity,
    complete,
    probe: createPrivateReplayProbe(facade, probeEntry),
    probeEntry,
  };
}

describe("private owned replay probe", () => {
  it("isolates profile/environment, uses fixed argv and cleans only after owned stop", async () => {
    const { probe, candidate, facade, child, complete, identity, probeEntry } = await fixture();
    complete();
    const receipt = await probe(candidate, identity, new AbortController().signal);
    expect(receipt).toEqual({
      identity,
      execPath: candidate.executable.path,
      nodeMode: true,
      stopped: true,
    });
    expect(child.stop).toHaveBeenCalledTimes(1);
    const [command, args, options] = vi.mocked(facade.spawnOwnedPipedProcess).mock.calls[0]!;
    expect(command).toBe(candidate.executable.path);
    expect(args).toEqual([candidate.runner.path, "node-script", probeEntry]);
    expect(options.env.ELECTRON_RUN_AS_NODE).toBe("1");
    expect(options.env.HOME).toBe(path.join(options.cwd, "home"));
    expect(options.env.NODE_OPTIONS).toBeUndefined();
    expect(options.env.NODE_PATH).toBeUndefined();
    await expect(stat(options.cwd)).rejects.toMatchObject({ code: "ENOENT" });
    const isolated = privateProbeEnvironment(facade, options.cwd, {
      OPENAI_API_KEY: "secret",
      AMBLE_PASSWORD: "secret",
      PATH: "untrusted",
      SystemRoot: "system",
    });
    expect(isolated.OPENAI_API_KEY).toBeUndefined();
    expect(isolated.AMBLE_PASSWORD).toBeUndefined();
    expect(isolated.PATH).toBeUndefined();
    expect(isolated.SystemRoot).toBe("system");
  });
  it.each(["identity", "nonce", "execPath", "editorLoaded", "processType", "externalFlag"])(
    "rejects wrong %s proof while still stopping and cleaning",
    async (field) => {
      const { probe, candidate, identity, child, complete } = await fixture();
      complete((value) => {
        value[field] = "wrong";
      });
      await expect(probe(candidate, identity, new AbortController().signal)).rejects.toThrow();
      expect(child.stop).toHaveBeenCalledTimes(1);
      await expect(stat(roots.at(-1)!)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );
  it("requests stop after parent exit so a Windows-style helper can close", async () => {
    const { probe, candidate, identity, complete, child } = await fixture();
    complete(undefined, true);
    expect((await probe(candidate, identity, new AbortController().signal)).stopped).toBe(true);
    expect(child.stop).toHaveBeenCalledTimes(1);
  });
  it("refuses disabled fuse and pre-abort without any spawn", async () => {
    const { probe, candidate, identity, facade } = await fixture();
    candidate.fuseRunAsNode = "disabled";
    await expect(probe(candidate, identity, new AbortController().signal)).rejects.toThrow();
    candidate.fuseRunAsNode = "enabled";
    const controller = new AbortController();
    controller.abort();
    await expect(probe(candidate, identity, controller.signal)).rejects.toThrow();
    expect(facade.spawnOwnedPipedProcess).not.toHaveBeenCalled();
  });
  it.each(["overflow", "nonzero", "malformed"])(
    "stops and cleans on %s output",
    async (failure) => {
      const { probe, candidate, identity, child } = await fixture();
      const respond = () => {
        child.stdout.end(failure === "overflow" ? "x".repeat(8193) : "invalid-json");
        child.stderr.end();
        child.emit("exit", failure === "nonzero" ? 1 : 0);
        child.emit("close", failure === "nonzero" ? 1 : 0);
      };
      child.stdin.once("data", () => queueMicrotask(respond));
      await expect(probe(candidate, identity, new AbortController().signal)).rejects.toThrow();
      expect(child.stop).toHaveBeenCalledTimes(1);
      await expect(stat(roots.at(-1)!)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );
  it("retains synthetic profile and poisons future launches if stop is unconfirmed", async () => {
    const { probe, candidate, identity, facade, child, complete } = await fixture();
    complete();
    child.stop.mockRejectedValue(new Error("unconfirmed"));
    await expect(probe(candidate, identity, new AbortController().signal)).rejects.toThrow(
      "GIT_TOOLS_EDITOR_CLEANUP_UNCONFIRMED",
    );
    expect((await stat(roots.at(-1)!)).isDirectory()).toBe(true);
    await expect(probe(candidate, identity, new AbortController().signal)).rejects.toThrow();
    expect(facade.spawnOwnedPipedProcess).toHaveBeenCalledTimes(1);
  });
  it("drains stop on abort before deleting the profile", async () => {
    const { probe, candidate, identity, child } = await fixture();
    let spawned!: () => void;
    const entered = new Promise<void>((resolve) => {
      spawned = resolve;
    });
    child.stdin.once("data", spawned);
    let finishStop!: () => void;
    child.stop.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishStop = resolve;
        }),
    );
    const controller = new AbortController();
    const result = probe(candidate, identity, controller.signal).catch((error: unknown) => error);
    await entered;
    controller.abort();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(child.stop).toHaveBeenCalledTimes(1);
    expect((await stat(roots.at(-1)!)).isDirectory()).toBe(true);
    finishStop();
    expect(await result).toBeInstanceOf(Error);
    await expect(stat(roots.at(-1)!)).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("awaits one memoized successful retirement before returning or removing the profile", async () => {
    const { probe, candidate, identity, child, complete } = await fixture();
    complete();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let finishStop!: () => void;
    child.stop.mockImplementation(async () => {
      entered();
      await new Promise<void>((resolve) => {
        finishStop = resolve;
      });
    });
    let returned = false;
    const outcome = probe(candidate, identity, new AbortController().signal).then((receipt) => {
      returned = true;
      return receipt;
    });
    await started;
    child.emit("exit", 0);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(child.stop).toHaveBeenCalledTimes(1);
    expect(returned).toBe(false);
    expect((await stat(roots.at(-1)!)).isDirectory()).toBe(true);
    finishStop();
    expect((await outcome).stopped).toBe(true);
    expect(child.stop).toHaveBeenCalledTimes(1);
    await expect(stat(roots.at(-1)!)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
