import path from "node:path";

/** Actual parent-process facts, never a persisted/client readiness claim. */
export interface ReplayParentNodeFacts {
  execPath: string;
  platform: NodeJS.Platform;
  nodeVersion: string;
  electronVersion?: string;
  processType?: unknown;
  runAsNode?: string;
  execArgv: readonly string[];
}

export interface ReplayParentNodeAdmission {
  kind: "electron-node-worker";
  executable: string;
  platform: NodeJS.Platform;
  nodeVersion: string;
  electronVersion: string;
  execArgv: readonly [];
}

export function currentReplayParentNodeFacts(): ReplayParentNodeFacts {
  return {
    execPath: process.execPath,
    platform: process.platform,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
    processType: Reflect.get(process, "type"),
    runAsNode: process.env.ELECTRON_RUN_AS_NODE,
    execArgv: [...process.execArgv],
  };
}

/**
 * The packaged supervisor's worker spawn uses [runner,node-script,entry] with no
 * Node CLI flags. Desktop's supervisor-only DEP0040 flag is not a worker flag.
 * Probe argv uses the same empty execArgv contract. Do not guess allowed flags.
 */
export function admitReplayParentNode(facts: ReplayParentNodeFacts): ReplayParentNodeAdmission {
  const version = /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/;
  if (
    facts.processType !== undefined ||
    facts.runAsNode !== "1" ||
    !facts.electronVersion ||
    !version.test(facts.electronVersion) ||
    !version.test(facts.nodeVersion) ||
    facts.execArgv.length !== 0 ||
    !path.isAbsolute(facts.execPath) ||
    facts.execPath.includes("\0") ||
    /[\r\n]/.test(facts.execPath) ||
    !["win32", "darwin", "linux"].includes(facts.platform)
  ) {
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  }
  return Object.freeze({
    kind: "electron-node-worker",
    executable: facts.execPath,
    platform: facts.platform,
    nodeVersion: facts.nodeVersion,
    electronVersion: facts.electronVersion,
    execArgv: Object.freeze([]) as readonly [],
  });
}
