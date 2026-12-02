import { mkdirSync } from "node:fs";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerReplayFacade } from "./public-contracts.js";

const mocks = vi.hoisted(() => ({ logical: vi.fn(), probe: vi.fn() }));
vi.mock("./artifact-io.js", async (original) => ({
  ...(await original<typeof import("./artifact-io.js")>()),
  logicalEntryHash: mocks.logical,
}));
vi.mock("./probe.js", () => ({ createPrivateReplayProbe: () => mocks.probe }));

import { createPackagedReplayRuntime, packagedReplayPaths } from "./packaged-adapters.js";

const roots: string[] = [];
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
function thinMacFuse(state: number, cpu = 0x0100000c, subtype = 0): Buffer {
  const header = Buffer.alloc(48);
  header.writeUInt32LE(0xfeedfacf, 0);
  header.writeUInt32LE(cpu, 4);
  header.writeUInt32LE(subtype, 8);
  header.writeUInt32LE(6, 12);
  header.writeUInt32LE(1, 16);
  header.writeUInt32LE(16, 20);
  header.writeUInt32LE(0x2a, 32); // Framed LC_SOURCE_VERSION fixture.
  header.writeUInt32LE(16, 36);
  return Buffer.concat([
    header,
    Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX"),
    Buffer.from([1, 8, state, 48, 49, 48, 48, 49, 48, 48]),
  ]);
}
function universalMacFuse(secondState: number, wide = false): Buffer {
  const slices = [thinMacFuse(49, 0x01000007, 3), thinMacFuse(secondState)];
  const entrySize = wide ? 32 : 20;
  const first = Math.ceil((8 + 2 * entrySize) / 16) * 16;
  const second = Math.ceil((first + slices[0]!.length) / 16) * 16;
  const bytes = Buffer.alloc(second + slices[1]!.length);
  bytes.writeUInt32BE(wide ? 0xcafebabf : 0xcafebabe, 0);
  bytes.writeUInt32BE(2, 4);
  for (const [index, slice] of slices.entries()) {
    const at = 8 + index * entrySize;
    bytes.writeUInt32BE(slice.readUInt32LE(4), at);
    bytes.writeUInt32BE(slice.readUInt32LE(8), at + 4);
    const offset = index === 0 ? first : second;
    if (wide) {
      bytes.writeBigUInt64BE(BigInt(offset), at + 8);
      bytes.writeBigUInt64BE(BigInt(slice.length), at + 16);
    } else {
      bytes.writeUInt32BE(offset, at + 8);
      bytes.writeUInt32BE(slice.length, at + 12);
    }
    bytes.writeUInt32BE(4, at + (wide ? 24 : 16));
    slice.copy(bytes, offset);
  }
  return bytes;
}
afterEach(async () => {
  vi.clearAllMocks();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture(fuse = 49, platform: NodeJS.Platform = "win32") {
  const root = await mkdtemp(path.join(os.tmpdir(), "replay-package-test-"));
  roots.push(root);
  const resources =
    platform === "darwin" ? path.join(root, "Amble.app", "Contents", "Resources") : root;
  await mkdir(resources, { recursive: true });
  const moduleDirectory = path.join(
    resources,
    "app.asar",
    "dist",
    "features",
    "workspaces",
    "git-replay-runtime",
  );
  const paths = packagedReplayPaths(moduleDirectory);
  const executable = path.join(root, "Amble.exe");
  // Tiny official V1 fuse-wire fixture, never a runnable executable.
  const fuseBytes = Buffer.concat([
    Buffer.from("fixture-dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX"),
    Buffer.from([1, 8, fuse, 48, 49, 48, 48, 49, 48, 48]),
  ]);
  await writeFile(executable, fuseBytes);
  const framework = path.join(
    root,
    "Amble.app",
    "Contents",
    "Frameworks",
    "Electron Framework.framework",
    "Electron Framework",
  );
  if (platform === "darwin") {
    await mkdir(path.dirname(framework), { recursive: true });
    await writeFile(framework, thinMacFuse(fuse));
  }
  await writeFile(paths.archive, "synthetic archive identity");
  await mkdir(path.dirname(paths.runner), { recursive: true });
  await writeFile(paths.runner, "fixed runner");
  const helper = path.join(
    paths.unpacked,
    "node_modules",
    "@getpaseo",
    "server",
    "dist",
    "server",
    "utils",
    "native",
    "windows",
    "ProjectJobHost.exe",
  );
  await mkdir(path.dirname(helper), { recursive: true });
  await writeFile(helper, "synthetic native helper");
  mocks.logical.mockImplementation(async (entry: string) => {
    if (entry === paths.editor) return hash("fixed editor");
    if (entry === paths.probe) return hash("fixed probe");
    throw new Error("unexpected logical path");
  });
  mocks.probe.mockImplementation(async (candidate, identity) => ({
    identity,
    execPath: candidate.executable.path,
    nodeMode: true,
    stopped: true,
  }));
  const facade: ServerReplayFacade = {
    replayArtifactHash: vi.fn(async (file, limit) => {
      const bytes = await readFile(file);
      if (limit !== undefined && bytes.length > limit) throw new Error("oversized");
      return hash(bytes);
    }),
    // Fixture serialization only, not the production host identity implementation.
    replayRuntimeIdentity: (candidate) =>
      hash(
        JSON.stringify([
          candidate.kind,
          candidate.executable,
          candidate.entry,
          candidate.runner,
          candidate.jobHelper,
          candidate.fuseRunAsNode,
        ]),
      ),
    projectJobHelperPath: () => helper,
    ensurePrivateDirectory: (dir) => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    },
    createExternalCommandProcessEnv: vi.fn(),
    buildSelfNodeCommand: vi.fn(),
    spawnOwnedPipedProcess: vi.fn(),
  };
  const controller = new AbortController();
  const runtime = createPackagedReplayRuntime(facade, {
    signal: controller.signal,
    moduleDirectory,
    parentFacts: {
      execPath: executable,
      platform,
      electronVersion: "44.2.0",
      nodeVersion: "24.20.0",
      runAsNode: "1",
      execArgv: [],
    },
  });
  return { runtime, facade, paths, executable, controller, helper, framework };
}

describe("actual packaged replay adapters with inert artifact fixtures", () => {
  it("uses official fuse parsing of pinned bytes and supplies an identity-bound factory", async () => {
    const { runtime, paths, helper } = await fixture();
    try {
      const value = await runtime.trustedRuntime();
      expect(value.entryPoint).toBe(paths.editor);
      expect(value.entryPointHash).toBe(hash("fixed editor"));
      expect(value.selfNode.entry.archive?.path).toBe(paths.archive);
      expect(value.selfNode.jobHelper?.path).toBe(helper);
      expect(await value.verifyArchiveEntry(value.selfNode.entry)).toBe(true);
      await runtime.trustedRuntime();
      expect(mocks.probe).toHaveBeenCalledTimes(1);
    } finally {
      await runtime.dispose();
    }
  });
  it.each([48, 114, 144, 0])("refuses fuse state %i before probe", async (state) => {
    const { runtime } = await fixture(state);
    await expect(runtime.trustedRuntime()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(mocks.probe).not.toHaveBeenCalled();
    await runtime.dispose();
  });
  it("refuses an absent fuse wire before probe", async () => {
    const { runtime, executable } = await fixture();
    await writeFile(executable, "not an Electron fuse wire");
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).not.toHaveBeenCalled();
    await runtime.dispose();
  });
  it("refuses ambiguous fuse wires before probe", async () => {
    const { runtime, executable } = await fixture();
    const bytes = await readFile(executable);
    await writeFile(executable, Buffer.concat([bytes, bytes]));
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).not.toHaveBeenCalled();
    await runtime.dispose();
  });
  it("refuses truncated declared fuse payload before probe", async () => {
    const { runtime, executable } = await fixture();
    const bytes = await readFile(executable);
    bytes[Buffer.from("fixture-dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX").length + 1] = 255;
    await writeFile(executable, bytes);
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).not.toHaveBeenCalled();
    await runtime.dispose();
  });
  it.each(["archive", "runner", "helper", "executable"])(
    "retires changed %s pins without reprobe",
    async (field) => {
      const { runtime, paths, helper, executable } = await fixture();
      await runtime.trustedRuntime();
      const files: Record<string, string> = {
        archive: paths.archive,
        runner: paths.runner,
        helper,
        executable,
      };
      await writeFile(files[field]!, "changed bytes");
      await expect(runtime.trustedRuntime()).rejects.toThrow();
      expect(mocks.probe).toHaveBeenCalledTimes(1);
      await runtime.dispose();
    },
  );
  it("rejects logical editor/probe drift and foreign verifier requests", async () => {
    const { runtime, paths } = await fixture();
    const value = await runtime.trustedRuntime();
    expect(
      await value.verifyArchiveEntry({ ...value.selfNode.entry, path: path.resolve("foreign") }),
    ).toBe(false);
    mocks.logical.mockImplementation(async (entry: string) =>
      entry === paths.editor ? hash("fixed editor") : hash("changed probe"),
    );
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).toHaveBeenCalledTimes(1);
    await runtime.dispose();
  });
  it.each(["darwin", "linux"] as const)("omits native helper on %s", async (platform) => {
    const { runtime } = await fixture(49, platform);
    expect((await runtime.trustedRuntime()).selfNode.jobHelper).toBeUndefined();
    await runtime.dispose();
  });
  it("pins the macOS framework in factory and host archive-verifier calls", async () => {
    const { runtime, framework } = await fixture(49, "darwin");
    const value = await runtime.trustedRuntime();
    await writeFile(framework, "changed framework fuses");
    expect(await value.verifyArchiveEntry(value.selfNode.entry)).toBe(false);
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).toHaveBeenCalledTimes(1);
    await runtime.dispose();
  });
  it.each([false, true])(
    "qualifies all enabled fat Mach-O slices (64-bit container: %s)",
    async (wide) => {
      const { runtime, framework } = await fixture(49, "darwin");
      await writeFile(framework, universalMacFuse(49, wide));
      expect((await runtime.trustedRuntime()).selfNode.fuseRunAsNode).toBe("enabled");
      expect(mocks.probe).toHaveBeenCalledTimes(1);
      await runtime.dispose();
    },
  );
  it.each([48, 114, 144, 0])("refuses universal slice fuse %i before probe", async (state) => {
    const { runtime, framework } = await fixture(49, "darwin");
    await writeFile(framework, universalMacFuse(state));
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    expect(mocks.probe).not.toHaveBeenCalled();
    await runtime.dispose();
  });
  it("passes cancellation/deadline to the existing physical hash owner and drains it", async () => {
    const { runtime, facade } = await fixture();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let finish!: () => void;
    let observed: AbortSignal | undefined;
    facade.replayArtifactHash = vi.fn(async (_file, _limit, options) => {
      observed = options?.signal;
      expect(Number.isFinite(options?.deadlineAt)).toBe(true);
      entered();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return hash("irrelevant after abort");
    });
    const request = runtime.trustedRuntime().catch((error: unknown) => error);
    await started;
    let disposed = false;
    const stopping = runtime.dispose().then(() => {
      disposed = true;

      return undefined;
    });
    await Promise.resolve();
    expect(observed?.aborted).toBe(true);
    expect(disposed).toBe(false);
    finish();
    expect(await request).toBeInstanceOf(Error);
    await stopping;
    expect(mocks.probe).not.toHaveBeenCalled();
  });
  it("drains a returned host archive-verifier callback during disposal", async () => {
    const { runtime, facade } = await fixture();
    const value = await runtime.trustedRuntime();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let finish!: () => void;
    const hashOwner = facade.replayArtifactHash;
    facade.replayArtifactHash = vi.fn(async (file, limit, options) => {
      entered();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return hashOwner(file, limit, options);
    });
    const verification = value.verifyArchiveEntry(value.selfNode.entry);
    await started;
    let disposed = false;
    const stopping = runtime.dispose().then(() => {
      disposed = true;

      return undefined;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(disposed).toBe(false);
    finish();
    expect(await verification).toBe(false);
    await stopping;
    expect(await value.verifyArchiveEntry(value.selfNode.entry)).toBe(false);
    expect(facade.replayArtifactHash).toHaveBeenCalledTimes(1);
  });
  it("fails closed on abort/disposal and rejects nonpackaged module roots", async () => {
    const { runtime, controller } = await fixture();
    controller.abort();
    await expect(runtime.trustedRuntime()).rejects.toThrow();
    await Promise.all([runtime.dispose(), runtime.dispose()]);
    expect(mocks.probe).not.toHaveBeenCalled();
    expect(() => packagedReplayPaths(path.resolve("unpackaged-feature"))).toThrow();
  });
});
