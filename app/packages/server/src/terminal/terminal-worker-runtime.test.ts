// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, describe, expect, it } from "vitest";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isPlatform } from "../test-utils/platform.js";
import {
  installedBundleDirectory,
  prepareTerminalWorkerRuntime,
  pruneTerminalWorkerRuntimes,
  TerminalWorkerRuntimeError,
} from "./terminal-worker-runtime.js";
import {
  terminalWorkerDirectory,
  writeTerminalWorkerRecord,
  type TerminalWorkerRecord,
} from "./terminal-worker-record.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const temporaryDirs: string[] = [];

afterEach(() => {
  for (const dir of temporaryDirs.splice(0)) removeTempDirSync(dir);
});

function makeDir(prefix: string): string {
  const dir = createTempDirSync(prefix, { cleanup: "manual" });
  temporaryDirs.push(dir);
  return dir;
}

// A built bundle directory and a node-pty package shaped like the real ones.
function makeSources(bundleSource = "export {};\n"): {
  bundleDirectory: string;
  nodePtyDirectory: string;
} {
  const bundleDirectory = makeDir("tw-bundle-");
  writeFileSync(path.join(bundleDirectory, "terminal-worker.mjs"), bundleSource);
  mkdirSync(path.join(bundleDirectory, "shell-integration", "zsh"), { recursive: true });
  writeFileSync(path.join(bundleDirectory, "shell-integration", "zsh", ".zshenv"), "# zsh\n");
  mkdirSync(path.join(bundleDirectory, "wasm"));
  writeFileSync(path.join(bundleDirectory, "wasm", "ghostty-vt.wasm"), "vt");
  const nodePtyDirectory = makeDir("tw-node-pty-");
  writeFileSync(path.join(nodePtyDirectory, "package.json"), '{"version":"1.2.3"}\n');
  mkdirSync(path.join(nodePtyDirectory, "lib"));
  writeFileSync(path.join(nodePtyDirectory, "lib", "index.js"), "module.exports = {};\n");
  const native = path.join(nodePtyDirectory, "prebuilds", `${process.platform}-${process.arch}`);
  mkdirSync(native, { recursive: true });
  writeFileSync(path.join(native, "pty.node"), "native");
  writeFileSync(path.join(native, "spawn-helper"), "#!/bin/sh\n", { mode: 0o755 });
  chmodSync(path.join(native, "spawn-helper"), 0o755);
  // Another platform's build is not copied.
  mkdirSync(path.join(nodePtyDirectory, "prebuilds", "other-platform"));
  return { bundleDirectory, nodePtyDirectory };
}

function recordNaming(runtime: string | null, pid = 4242): TerminalWorkerRecord {
  return {
    recordId: `record-${pid}`,
    pid,
    bootId: null,
    createdAt: new Date().toISOString(),
    identity: { startedAt: "Thu Jan  1 00:00:00 1970", commandLine: "worker" },
    protocolVersion: 1,
    paseoVersion: "1.0.0",
    socketPath: "/tmp/does-not-exist.sock",
    secret: "secret",
    runtime,
    terminals: [],
  };
}

// Gives back the write access a test took from a copy. Prune can have renamed the copy, so this
// walks every directory under the terminal-worker root.
function restoreWriteAccess(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = path.join(directory, entry.name);
    chmodSync(child, 0o755);
    restoreWriteAccess(child);
  }
}

// Inside the 3 s delete retry window, and well past one delete attempt on a small copy.
const DELETABLE_AGAIN_AFTER_MS = 300;

describe("terminal worker runtime copy", () => {
  it("copies the bundle, its shell integration and this platform's node-pty into the home", async () => {
    const home = makeDir("tw-runtime-home-");
    const entry = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0-beta.1",
      ...makeSources(),
    });

    const directory = path.join(terminalWorkerDirectory(home), entry.runtime!);
    expect(entry.runtime).toMatch(/^1\.0\.0-beta\.1-[0-9a-f]{12}$/);
    expect(entry.scriptPath).toBe(path.join(directory, "terminal-worker.mjs"));
    expect(entry.execArgv).toEqual([]);
    expect(existsSync(path.join(directory, "shell-integration", "zsh", ".zshenv"))).toBe(true);
    expect(readFileSync(path.join(directory, "wasm", "ghostty-vt.wasm"), "utf8")).toBe("vt");
    const nodePty = path.join(directory, "node_modules", "node-pty");
    expect(existsSync(path.join(nodePty, "lib", "index.js"))).toBe(true);
    expect(readdirSync(path.join(nodePty, "prebuilds"))).toEqual([
      `${process.platform}-${process.arch}`,
    ]);
    if (!isPlatform("win32")) {
      const helper = path.join(nodePty, "prebuilds", `${process.platform}-${process.arch}`);
      expect(statSync(path.join(helper, "spawn-helper")).mode & 0o111).toBe(0o111);
    }
  });

  it("copies the worker executable and the files it needs into the runtime copy", async () => {
    const home = makeDir("tw-runtime-home-");
    const executableSource = path.join(makeDir("tw-executable-"), "Amble.exe");
    writeFileSync(executableSource, "the installed executable");
    const companions = ["icudtl.dat", "snapshot_blob.bin", "v8_context_snapshot.bin"];
    for (const name of companions) {
      writeFileSync(path.join(path.dirname(executableSource), name), name);
    }
    const entry = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
      executableSource,
    });

    const directory = path.join(terminalWorkerDirectory(home), entry.runtime!);
    expect(entry.executablePath).toBe(path.join(directory, "Amble.exe"));
    expect(readFileSync(entry.executablePath!, "utf8")).toBe("the installed executable");
    for (const name of companions) {
      expect(readFileSync(path.join(directory, name), "utf8")).toBe(name);
    }
    // A copy missing one of those files is completed rather than reused.
    rmSync(path.join(directory, "icudtl.dat"));
    const repaired = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
      executableSource,
    });
    expect(repaired.executablePath).toBe(entry.executablePath);
    expect(readFileSync(path.join(directory, "icudtl.dat"), "utf8")).toBe("icudtl.dat");
  });

  it("reuses a finished copy of the same content and makes a new one for a different build", async () => {
    const home = makeDir("tw-runtime-home-");
    const sources = makeSources();
    const first = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...sources,
    });
    const marker = path.join(terminalWorkerDirectory(home), first.runtime!, "terminal-worker.mjs");
    writeFileSync(marker, "// the running copy\n");

    const again = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...sources,
    });
    const rebuilt = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources("export const rebuilt = true;\n"),
    });

    expect(again.runtime).toBe(first.runtime);
    expect(statSync(marker).size).toBe("// the running copy\n".length);
    expect(rebuilt.runtime).not.toBe(first.runtime);
  });

  it("replaces a copy an earlier run left unfinished", async () => {
    const home = makeDir("tw-runtime-home-");
    const sources = makeSources();
    const first = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...sources,
    });
    const directory = path.join(terminalWorkerDirectory(home), first.runtime!);
    rmSync(directory, { recursive: true });
    mkdirSync(directory);

    await prepareTerminalWorkerRuntime({ paseoHome: home, paseoVersion: "1.0.0", ...sources });

    expect(existsSync(path.join(directory, "terminal-worker.mjs"))).toBe(true);
  });

  it("fails before copying anything when node-pty has no native build for this platform", async () => {
    const home = makeDir("tw-runtime-home-");
    const sources = makeSources();
    rmSync(path.join(sources.nodePtyDirectory, "prebuilds"), { recursive: true });

    await expect(
      prepareTerminalWorkerRuntime({ paseoHome: home, paseoVersion: "1.0.0", ...sources }),
    ).rejects.toThrow(TerminalWorkerRuntimeError);
    expect(readdirSync(terminalWorkerDirectory(home))).toEqual([]);
  });

  it("removes only copies no worker record names", async () => {
    const home = makeDir("tw-runtime-home-");
    const used = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
    });
    const unused = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "0.9.0",
      ...makeSources(),
    });
    writeTerminalWorkerRecord(home, recordNaming(used.runtime));
    const socketDirectory = path.join(terminalWorkerDirectory(home), "sock");
    mkdirSync(socketDirectory);

    const result = await pruneTerminalWorkerRuntimes(home);

    expect(result.removed).toEqual([path.join(terminalWorkerDirectory(home), unused.runtime!)]);
    expect(existsSync(path.dirname(used.scriptPath))).toBe(true);
    expect(existsSync(socketDirectory)).toBe(true);
  });

  it("keeps this installation's copy when no record names it", async () => {
    const home = makeDir("tw-runtime-home-");
    const installed = makeSources();
    const other = makeSources();
    writeFileSync(path.join(other.bundleDirectory, "terminal-worker.mjs"), "// an older build");
    const own = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...installed,
    });
    const old = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "0.9.0",
      ...other,
    });

    const result = await pruneTerminalWorkerRuntimes(home, { sources: installed });

    expect(result.removed).toEqual([path.join(terminalWorkerDirectory(home), old.runtime!)]);
    expect(existsSync(own.scriptPath)).toBe(true);
  });

  it("tells this version's copy from another version's when the files are the same", async () => {
    const home = makeDir("tw-runtime-home-");
    const installed = makeSources();
    const prepare = (paseoVersion: string) =>
      prepareTerminalWorkerRuntime({ paseoHome: home, paseoVersion, ...installed });
    const own = await prepare("1.0.0");
    const old = await prepare("0.9.0");

    // The supervisor and the CLI do not say which version they are, so both stay.
    expect((await pruneTerminalWorkerRuntimes(home, { sources: installed })).removed).toEqual([]);
    const result = await pruneTerminalWorkerRuntimes(home, {
      paseoVersion: "1.0.0",
      sources: installed,
    });

    expect(result.removed).toEqual([path.join(terminalWorkerDirectory(home), old.runtime!)]);
    expect(existsSync(own.scriptPath)).toBe(true);
  });

  it("finds the bundle from both compiled copies of the module", () => {
    const dist = makeDir("tw-dist-");
    const bundle = path.join(dist, "server", "terminal-worker");
    mkdirSync(bundle, { recursive: true });
    writeFileSync(path.join(bundle, "terminal-worker.mjs"), "export {};\n");
    for (const tree of ["server", "src"]) {
      const module = path.join(dist, tree, "terminal", "terminal-worker-runtime.js");
      expect(path.resolve(installedBundleDirectory(pathToFileURL(module).href))).toBe(bundle);
    }
  });

  it("leaves a copy that is still being written", async () => {
    const home = makeDir("tw-runtime-home-");
    const executableSource = path.join(makeDir("tw-executable-"), "Amble.exe");
    writeFileSync(executableSource, "the installed executable");
    const copying = prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
      executableSource,
    });

    expect((await pruneTerminalWorkerRuntimes(home)).removed).toEqual([]);
    expect(existsSync((await copying).executablePath!)).toBe(true);
  });

  it("removes nothing while a record cannot be read", async () => {
    const home = makeDir("tw-runtime-home-");
    const copy = await prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
    });
    writeFileSync(path.join(terminalWorkerDirectory(home), "4242.json"), "{ not json");

    expect((await pruneTerminalWorkerRuntimes(home)).removed).toEqual([]);
    expect(existsSync(copy.scriptPath)).toBe(true);
  });

  it("allows overlapping prunes of the same unused copy", async () => {
    const home = makeDir("tw-runtime-home-");
    const copy = prepareTerminalWorkerRuntime({
      paseoHome: home,
      paseoVersion: "1.0.0",
      ...makeSources(),
    });

    const results = await Promise.all([
      pruneTerminalWorkerRuntimes(home),
      pruneTerminalWorkerRuntimes(home),
    ]);

    expect(results.flatMap((result) => result.failed)).toEqual([]);
    expect(readdirSync(terminalWorkerDirectory(home))).toEqual([]);
    expect(existsSync(copy.scriptPath)).toBe(false);
  });

  // A delete can fail partway: rm removes the marker in the copy root, then stops at a file it
  // cannot delete deeper down (node-pty's .node held open on Windows). A read-only directory
  // stands in for that file here. chmod cannot stop root, and Windows has no read-only directories.
  it.skipIf(isPlatform("win32") || process.getuid?.() === 0)(
    "removes a copy on the next prune after its delete failed partway",
    async () => {
      const home = makeDir("tw-runtime-home-");
      const used = await prepareTerminalWorkerRuntime({
        paseoHome: home,
        paseoVersion: "1.0.0",
        ...makeSources(),
      });
      const unused = await prepareTerminalWorkerRuntime({
        paseoHome: home,
        paseoVersion: "0.9.0",
        ...makeSources(),
      });
      writeTerminalWorkerRecord(home, recordNaming(used.runtime));
      const root = terminalWorkerDirectory(home);
      const locked = path.join(
        path.dirname(unused.scriptPath),
        "node_modules",
        "node-pty",
        "prebuilds",
        `${process.platform}-${process.arch}`,
      );
      chmodSync(locked, 0o555);
      let first: Awaited<ReturnType<typeof pruneTerminalWorkerRuntimes>>;
      try {
        first = await pruneTerminalWorkerRuntimes(home);
      } finally {
        restoreWriteAccess(root);
      }

      expect(first.removed).toEqual([]);
      expect(first.failed).toHaveLength(1);
      expect(first.failed[0]?.error).toMatch(/EACCES/);

      const second = await pruneTerminalWorkerRuntimes(home);

      expect(second.failed).toEqual([]);
      expect(second.removed).toHaveLength(1);
      expect(readdirSync(root).sort()).toEqual([used.runtime!, "4242.json"].sort());
      expect(existsSync(used.scriptPath)).toBe(true);
    },
  );

  // On Linux and macOS, EACCES on a copy means the daemon user cannot delete it (a copy left by a
  // daemon that ran under sudo, say), so the delete fails at once. This copy turns deletable again
  // after a moment: a delete that waited for it would remove it. chmod cannot stop root from
  // deleting, and Windows has no read-only directories.
  it.skipIf(isPlatform("win32") || process.getuid?.() === 0)(
    "fails at once on a copy the daemon cannot delete",
    async () => {
      const home = makeDir("tw-runtime-home-");
      const copy = await prepareTerminalWorkerRuntime({
        paseoHome: home,
        paseoVersion: "1.0.0",
        ...makeSources(),
      });
      const root = terminalWorkerDirectory(home);
      const directory = path.dirname(copy.scriptPath);
      chmodSync(directory, 0o555);
      const restore = setTimeout(() => restoreWriteAccess(root), DELETABLE_AGAIN_AFTER_MS);
      try {
        const result = await pruneTerminalWorkerRuntimes(home);

        expect(result.removed).toEqual([]);
        expect(result.failed.map((entry) => entry.directory)).toEqual([directory]);
        expect(result.failed[0]?.error).toMatch(/EACCES/);
      } finally {
        clearTimeout(restore);
        restoreWriteAccess(root);
      }
    },
  );
});

describe("terminal worker bundle", () => {
  // The copy holds the bundle and node-pty only. A package the bundle loads at run time
  // (a require hidden from esbuild behind createRequire) would be missing from it.
  it("loads nothing at run time but Node built-ins and node-pty", async () => {
    const outDir = makeDir("tw-bundle-build-");
    const script = fileURLToPath(
      new URL("../../scripts/build-terminal-worker.mjs", import.meta.url),
    );
    const { buildTerminalWorkerBundle } = (await import(script)) as {
      buildTerminalWorkerBundle(input: { outDir: string }): Promise<void>;
    };
    await buildTerminalWorkerBundle({ outDir });

    const bundle = readFileSync(path.join(outDir, "terminal-worker.mjs"), "utf8");
    const loaded = new Set<string>();
    for (const match of bundle.matchAll(
      /(?:\brequire\w*(?:\.resolve)?\(|\bfrom\s+|\bimport\s*\()\s*"([^"]+)"/g,
    )) {
      loaded.add(match[1]!);
    }
    const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
    const packages = [...loaded].filter((specifier) => !builtins.has(specifier));
    expect(packages.map((specifier) => specifier.split("/")[0])).toEqual(
      packages.map(() => "node-pty"),
    );
    expect(existsSync(path.join(outDir, "shell-integration", "zsh"))).toBe(true);
  });
});
