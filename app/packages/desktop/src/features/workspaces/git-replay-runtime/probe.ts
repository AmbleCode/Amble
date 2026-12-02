import { mkdtemp, realpath, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { DesktopReplayRuntimeCandidate, DesktopReplayProbeReceipt } from "./owner.js";
import type { ServerReplayFacade } from "./public-contracts.js";
import { assertLive } from "./artifact-io.js";

const PROBE_DEADLINE_MS = 20_000;
const OUTPUT_LIMIT = 8 * 1024;

function deny(): never {
  throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
}

export function privateProbeEnvironment(
  facade: ServerReplayFacade,
  root: string,
  inherited: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const osEnvironment: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(inherited)) {
    if (["SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "LANG", "LC_ALL"].includes(key.toUpperCase())) {
      osEnvironment[key] = inherited[key];
    }
  }
  return facade.createExternalCommandProcessEnv("git-replay-probe", osEnvironment, {
    HOME: path.join(root, "home"),
    USERPROFILE: path.join(root, "home"),
    APPDATA: path.join(root, "appdata"),
    LOCALAPPDATA: path.join(root, "localappdata"),
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    XDG_DATA_HOME: path.join(root, "data"),
    XDG_STATE_HOME: path.join(root, "state"),
    TMPDIR: path.join(root, "tmp"),
    TMP: path.join(root, "tmp"),
    TEMP: path.join(root, "tmp"),
    NODE_ENV: "production",
    NODE_OPTIONS: undefined,
    NODE_PATH: undefined,
  });
}

/** One process owner, one retirement path, no application-mode retry. */
export function createPrivateReplayProbe(facade: ServerReplayFacade, fixedProbeEntry: string) {
  let cleanupUnconfirmed = false;
  return async (
    candidate: DesktopReplayRuntimeCandidate,
    identity: string,
    signal: AbortSignal,
  ): Promise<DesktopReplayProbeReceipt> => {
    assertLive(signal);
    if (
      cleanupUnconfirmed ||
      candidate.fuseRunAsNode !== "enabled" ||
      !/^[a-f0-9]{64}$/.test(identity)
    )
      deny();
    const parent = await realpath(os.tmpdir());
    const root = await mkdtemp(path.join(parent, "amble-replay-probe-"));
    if (path.dirname(root) !== parent) deny();
    let child: ReturnType<ServerReplayFacade["spawnOwnedPipedProcess"]> | undefined;
    let stopped = false;
    let retirement: Promise<void> | undefined;
    let removeListeners: (() => void) | undefined;
    let report: DesktopReplayProbeReceipt | undefined;
    const retireProbe = async () => {
      let cleanupFailure = false;
      try {
        // Keep listeners attached until stop settles to absorb late stream errors.
        if (child) await (retirement ??= child.stop());
        stopped = true;
      } catch {
        cleanupUnconfirmed = true;
        cleanupFailure = true;
      }
      removeListeners?.();
      // Retain the isolated profile if owned retirement could not be proved.
      if (stopped) {
        try {
          await rm(root, { recursive: true, force: true, maxRetries: 0 });
        } catch {
          cleanupUnconfirmed = true;
          cleanupFailure = true;
        }
      }
      if (cleanupFailure) throw new Error("GIT_TOOLS_EDITOR_CLEANUP_UNCONFIRMED");
    };
    const nonce = randomBytes(32).toString("hex");
    const validateReceipt = (output: string) => {
      const value: unknown = JSON.parse(output);
      if (!value || typeof value !== "object") deny();
      const receipt = value as Record<string, unknown>;
      const keys = [
        "identity",
        "nonce",
        "execPath",
        "node",
        "electron",
        "processType",
        "selfFlag",
        "externalFlag",
        "editorLoaded",
      ];
      if (
        Object.keys(receipt).length !== keys.length ||
        keys.some((key) => !(key in receipt)) ||
        receipt.identity !== identity ||
        receipt.nonce !== nonce ||
        receipt.execPath !== candidate.executable.path ||
        receipt.node !== process.versions.node ||
        receipt.electron !== process.versions.electron ||
        typeof receipt.node !== "string" ||
        typeof receipt.electron !== "string" ||
        receipt.processType !== null ||
        receipt.selfFlag !== "1" ||
        receipt.externalFlag !== null ||
        receipt.editorLoaded !== true
      )
        deny();
    };
    try {
      if ((await realpath(root)) !== root) deny();
      facade.ensurePrivateDirectory(root);
      const baseline = privateProbeEnvironment(facade, root, process.env);
      for (const key of [
        "HOME",
        "APPDATA",
        "LOCALAPPDATA",
        "XDG_CONFIG_HOME",
        "XDG_CACHE_HOME",
        "XDG_DATA_HOME",
        "XDG_STATE_HOME",
        "TMPDIR",
      ]) {
        const directory = baseline[key];
        if (!directory || path.dirname(directory) !== root) deny();
        facade.ensurePrivateDirectory(directory);
        if ((await realpath(directory)) !== directory) deny();
      }
      // buildSelfNodeCommand starts with its process environment. Tombstone every
      // inherited key before restoring only this synthetic baseline and fixed flag.
      const tombstones: NodeJS.ProcessEnv = {};
      for (const key of Object.keys(process.env)) tombstones[key] = undefined;
      const invocation = facade.buildSelfNodeCommand(
        [candidate.runner.path, "node-script", fixedProbeEntry],
        { ...tombstones, ...baseline, ELECTRON_RUN_AS_NODE: "1" },
      );
      if (
        (await realpath(invocation.command)) !== candidate.executable.path ||
        invocation.env.ELECTRON_RUN_AS_NODE !== "1" ||
        JSON.stringify(invocation.args) !==
          JSON.stringify([candidate.runner.path, "node-script", fixedProbeEntry])
      )
        deny();
      assertLive(signal);
      child = facade.spawnOwnedPipedProcess(invocation.command, invocation.args, {
        cwd: root,
        env: invocation.env,
        ...(candidate.jobHelper ? { helperPath: candidate.jobHelper.path } : {}),
        startupTimeoutMs: 3_000,
        stopTimeoutMs: 3_000,
      });
      const owned = child;
      const output = await new Promise<string>((resolve, reject) => {
        let size = 0;
        const stdout: Buffer[] = [];
        let settled = false;
        let closeCode: number | null | undefined;
        let outputEnded = owned.stdout.readableEnded;
        let errorOutputEnded = owned.stderr.readableEnded;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          if (error) reject(error);
          else resolve(Buffer.concat(stdout).toString("utf8"));
        };
        const collect = (save: boolean) => (chunk: Buffer | string) => {
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += bytes.length;
          if (size > OUTPUT_LIMIT) finish(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
          else if (save) stdout.push(bytes);
        };
        const onOutput = collect(true);
        const onErrorOutput = collect(false);
        const onExit = (code: number | null) => {
          if (code !== 0) finish(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
          else {
            // The Windows job helper stays alive until its owner sends stop.
            // Initiate retirement at parent exit, then drain pipes; waiting for
            // helper close before requesting stop would deadlock qualification.
            const stopping = (retirement ??= owned.stop());
            void stopping.then(
              () => {
                stopped = true;
                closeCode = 0;
                drained();

                return undefined;
              },
              () => finish(new Error("GIT_TOOLS_EDITOR_CLEANUP_UNCONFIRMED")),
            );
          }
        };
        const drained = () => {
          if (closeCode === 0 && outputEnded && errorOutputEnded) finish();
        };
        const onClose = (code: number | null) => {
          closeCode = code;
          if (code !== 0) finish(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
          else drained();
        };
        const onOutputEnd = () => {
          outputEnded = true;
          drained();
        };
        const onErrorOutputEnd = () => {
          errorOutputEnded = true;
          drained();
        };
        const onError = () => finish(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
        const onAbort = () => finish(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
        const timer = setTimeout(onError, PROBE_DEADLINE_MS);
        owned.stdout.on("data", onOutput);
        owned.stderr.on("data", onErrorOutput);
        owned.stdout.on("end", onOutputEnd);
        owned.stderr.on("end", onErrorOutputEnd);
        owned.stdout.on("error", onError);
        owned.stderr.on("error", onError);
        owned.on("exit", onExit);
        owned.on("close", onClose);
        owned.on("error", onError);
        owned.stdin.on("error", onError);
        signal.addEventListener("abort", onAbort, { once: true });
        removeListeners = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          owned.stdout.off("data", onOutput);
          owned.stderr.off("data", onErrorOutput);
          owned.stdout.off("end", onOutputEnd);
          owned.stderr.off("end", onErrorOutputEnd);
          owned.stdout.off("error", onError);
          owned.stderr.off("error", onError);
          owned.off("exit", onExit);
          owned.off("close", onClose);
          owned.off("error", onError);
          owned.stdin.off("error", onError);
        };
        if (signal.aborted) onAbort();
        else
          owned.stdin.end(
            JSON.stringify({
              identity,
              nonce,
              editorHash: candidate.entry.sha256,
            }),
          );
      });
      assertLive(signal);
      validateReceipt(output);
      report = { identity, execPath: candidate.executable.path, nodeMode: true, stopped: true };
    } finally {
      await retireProbe();
    }
    assertLive(signal);
    if (!report) deny();
    return report;
  };
}
