import path from "node:path";
import os from "node:os";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { getCurrentFuseWire, FuseVersion, FuseV1Options } from "@electron/fuses";
import { SENTINEL } from "@electron/fuses/dist/constants";
import {
  DesktopReplayRuntimeOwner,
  type DesktopReplayRuntimeCandidate,
  type DesktopReplayEntry,
  type DesktopReplayArtifact,
} from "./owner.js";
import {
  assertLive,
  copyPinnedArtifact,
  logicalEntryHash,
  PHYSICAL_LIMIT,
  ENTRY_LIMIT,
  singleSnapshotSentinel,
  copySnapshotRange,
} from "./artifact-io.js";
import { readMachOFuseSlices } from "./macho-fuse-slices.js";
import { createPrivateReplayProbe } from "./probe.js";
import type { DesktopReplayRuntime, ServerReplayFacade } from "./public-contracts.js";
import {
  admitReplayParentNode,
  currentReplayParentNodeFacts,
  type ReplayParentNodeFacts,
} from "./parent-node.js";

function deny(): never {
  throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
}

/** Fixed module-relative package paths, never client/env-selected runtime paths. */
export function packagedReplayPaths(moduleDirectory: string) {
  const archive = path.resolve(moduleDirectory, "../../../..");
  if (
    path.basename(archive) !== "app.asar" ||
    path.resolve(moduleDirectory) !==
      path.join(archive, "dist", "features", "workspaces", "git-replay-runtime")
  )
    deny();
  const unpacked = `${archive}.unpacked`;
  return {
    archive,
    unpacked,
    runner: path.join(unpacked, "dist", "daemon", "node-entrypoint-runner.js"),
    editor: path.join(
      archive,
      "node_modules",
      "@getpaseo",
      "server",
      "dist",
      "server",
      "features",
      "workspaces",
      "git-tools",
      "replay-editor-entry.js",
    ),
    probe: path.join(
      archive,
      "dist",
      "features",
      "workspaces",
      "git-replay-runtime",
      "probe-entry.js",
    ),
  };
}

/** Official read-only fuse parser observes a private snapshot of the pinned bytes. */
export async function pinnedRunAsNodeFuse(
  facade: ServerReplayFacade,
  executable: { path: string; sha256: string },
  signal: AbortSignal,
  platform: NodeJS.Platform,
): Promise<boolean> {
  assertLive(signal);
  const parent = await realpath(os.tmpdir());
  const work = await mkdtemp(path.join(parent, "amble-replay-fuse-"));
  if (path.dirname(work) !== parent) deny();
  try {
    if ((await realpath(work)) !== work) deny();
    facade.ensurePrivateDirectory(work);
    // A regular-file path avoids the official parser's macOS bundle path mapping.
    const snapshot = path.join(work, "electron-fuse-snapshot.bin");
    await copyPinnedArtifact(executable.path, snapshot, executable.sha256, signal);
    assertLive(signal);
    const slices =
      platform === "darwin"
        ? await readMachOFuseSlices(snapshot, signal)
        : [{ offset: 0, size: 0 }];
    // Require every actual supported slice, not merely the active/first slice.
    for (const [index, slice] of slices.entries()) {
      const target = platform === "darwin" ? path.join(work, `fuse-slice-${index}.bin`) : snapshot;
      if (platform === "darwin")
        await copySnapshotRange(snapshot, target, slice.offset, slice.size, signal);
      if (!(await singleSnapshotSentinel(target, SENTINEL, signal))) return false;
      const wire = await getCurrentFuseWire(target);
      assertLive(signal);
      // 49 is official FuseState.ENABLE (the package root exports no FuseState).
      if (wire.version !== FuseVersion.V1 || wire[FuseV1Options.RunAsNode] !== 49) return false;
    }
    return true;
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 0 });
  }
}

/** Test seam is trusted composition only; production supplies only facade/signal. */
interface PackagedReplayInputs {
  signal: AbortSignal;
  moduleDirectory?: string;
  parentFacts?: ReplayParentNodeFacts;
}

export function createPackagedReplayRuntime(
  facade: ServerReplayFacade,
  inputs: PackagedReplayInputs,
): DesktopReplayRuntime {
  const paths = packagedReplayPaths(inputs.moduleDirectory ?? __dirname);
  const parent = admitReplayParentNode(inputs.parentFacts ?? currentReplayParentNodeFacts());
  const platform = parent.platform;
  let initial: Promise<DesktopReplayRuntimeCandidate> | undefined;
  let probeHash: string | undefined;
  let fuseArtifact: DesktopReplayArtifact | undefined;
  const lifecycle = new AbortController();
  const abort = () => lifecycle.abort();
  inputs.signal.addEventListener("abort", abort, { once: true });
  if (inputs.signal.aborted) abort();
  const physical = async (file: string, maxBytes: number, signal: AbortSignal) => {
    assertLive(signal);
    const deadlineAt = performance.now() + 15_000;
    const sha256 = await facade.replayArtifactHash(file, maxBytes, { signal, deadlineAt });
    assertLive(signal);
    if (performance.now() > deadlineAt) deny();
    if (!/^[a-f0-9]{64}$/.test(sha256)) deny();
    return { path: file, sha256 };
  };
  const captureInitial = async (signal: AbortSignal): Promise<DesktopReplayRuntimeCandidate> => {
    assertLive(signal);
    const executable = await realpath(parent.executable);
    if (
      (await realpath(paths.archive)) !== paths.archive ||
      (await realpath(paths.runner)) !== paths.runner
    )
      deny();
    const candidate: DesktopReplayRuntimeCandidate = {
      kind: "electron",
      executable: await physical(executable, PHYSICAL_LIMIT, signal),
      runner: await physical(paths.runner, ENTRY_LIMIT, signal),
      entry: {
        path: paths.editor,
        sha256: await logicalEntryHash(paths.editor, signal),
        archive: await physical(paths.archive, PHYSICAL_LIMIT, signal),
      },
      fuseRunAsNode: "unknown",
    };
    probeHash = await logicalEntryHash(paths.probe, signal);
    if (platform === "win32") {
      const helper = facade.projectJobHelperPath();
      const relative = path.relative(paths.unpacked, helper);
      if (
        !relative ||
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative) ||
        (await realpath(helper)) !== helper
      )
        deny();
      candidate.jobHelper = await physical(helper, PHYSICAL_LIMIT, signal);
    }
    if (platform === "darwin") {
      // Official fuses resolve macOS executables to the outer bundle framework.
      // Capture that canonical physical image separately; the helper executable
      // remains the host bridge's actual process.execPath identity.
      const resources = path.dirname(paths.archive);
      const contents = path.dirname(resources);
      const bundle = path.dirname(contents);
      if (
        path.basename(resources) !== "Resources" ||
        path.basename(contents) !== "Contents" ||
        !path.basename(bundle).endsWith(".app")
      )
        deny();
      const framework = await realpath(
        path.join(contents, "Frameworks", "Electron Framework.framework", "Electron Framework"),
      );
      const relative = path.relative(await realpath(bundle), framework);
      if (
        !relative ||
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        deny();
      fuseArtifact = await physical(framework, PHYSICAL_LIMIT, signal);
    } else fuseArtifact = candidate.executable;
    if (!(await pinnedRunAsNodeFuse(facade, fuseArtifact, signal, platform))) deny();
    candidate.fuseRunAsNode = "enabled";
    return candidate;
  };
  const capture = async (signal: AbortSignal) => {
    initial ??= captureInitial(signal);
    const value = await initial;
    assertLive(signal);
    return structuredClone(value);
  };
  const verify = async (candidate: DesktopReplayRuntimeCandidate, signal: AbortSignal) => {
    try {
      const expected = await capture(signal);
      if (
        facade.replayRuntimeIdentity(candidate) !== facade.replayRuntimeIdentity(expected) ||
        candidate.fuseRunAsNode !== "enabled"
      )
        return false;
      for (const [file, maxBytes] of [
        [candidate.executable, PHYSICAL_LIMIT],
        [candidate.runner, ENTRY_LIMIT],
        [candidate.entry.archive!, PHYSICAL_LIMIT],
        ...(candidate.jobHelper ? [[candidate.jobHelper, PHYSICAL_LIMIT] as const] : []),
      ] as const) {
        if ((await physical(file.path, maxBytes, signal)).sha256 !== file.sha256) return false;
      }
      if (
        !fuseArtifact ||
        (await physical(fuseArtifact.path, PHYSICAL_LIMIT, signal)).sha256 !== fuseArtifact.sha256
      )
        return false;
      // The fuse was read from exact pinned bytes. Rechecking the executable pin
      // freshly rechecks those immutable fuse bytes without another 512 MiB copy.
      return true;
    } catch {
      return false;
    }
  };
  const verifyArchiveEntry = async (entry: DesktopReplayEntry, signal: AbortSignal) => {
    try {
      const expected = await capture(signal);
      if (
        !entry.archive ||
        entry.path !== paths.editor ||
        entry.archive.path !== paths.archive ||
        entry.sha256 !== expected.entry.sha256 ||
        entry.archive.sha256 !== expected.entry.archive!.sha256
      )
        return false;
      if (
        !fuseArtifact ||
        (await physical(fuseArtifact.path, PHYSICAL_LIMIT, signal)).sha256 !==
          fuseArtifact.sha256 ||
        (await physical(paths.archive, PHYSICAL_LIMIT, signal)).sha256 !== entry.archive.sha256 ||
        (await logicalEntryHash(paths.editor, signal)) !== entry.sha256 ||
        (await logicalEntryHash(paths.probe, signal)) !== probeHash
      )
        return false;
      return (
        (await physical(paths.archive, PHYSICAL_LIMIT, signal)).sha256 === entry.archive.sha256 &&
        (await physical(fuseArtifact.path, PHYSICAL_LIMIT, signal)).sha256 === fuseArtifact.sha256
      );
    } catch {
      return false;
    }
  };
  const owner = new DesktopReplayRuntimeOwner({
    signal: lifecycle.signal,
    platform,
    capture,
    verify,
    verifyArchiveEntry,
    identity: facade.replayRuntimeIdentity,
    probe: createPrivateReplayProbe(facade, paths.probe),
  });
  const archiveChecks = new Set<Promise<boolean>>();
  const publicArchiveVerifier = (entry: DesktopReplayEntry): Promise<boolean> => {
    if (lifecycle.signal.aborted) return Promise.resolve(false);
    const pending = verifyArchiveEntry(entry, lifecycle.signal).finally(() => {
      archiveChecks.delete(pending);
    });
    archiveChecks.add(pending);
    return pending;
  };
  let disposal: Promise<void> | undefined;
  return {
    async trustedRuntime() {
      const selfNode = await owner.readiness();
      return {
        entryPoint: paths.editor,
        entryPointHash: selfNode.entry.sha256,
        selfNode,
        verifyArchiveEntry: publicArchiveVerifier,
      };
    },
    dispose() {
      disposal ??= (async () => {
        abort();
        inputs.signal.removeEventListener("abort", abort);
        await owner.dispose();
        // Host bridge validation can call the returned verifier independently of
        // readiness(). New calls deny after abort; drain every admitted callback.
        await Promise.allSettled(archiveChecks);
      })();
      return disposal;
    },
  };
}
