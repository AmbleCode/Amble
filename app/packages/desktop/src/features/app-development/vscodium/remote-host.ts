import { stat } from "node:fs/promises";
import path from "node:path";
import type { IdeRemoteSession } from "./view.js";

/**
 * What Electron main offers the local daemon so an Owner or Developer on another
 * device can view this computer's embedded IDE through the rendered-browser stream.
 * The daemon names the folder; the engine token never leaves main.
 */
export interface RemoteIdeHost {
  open(folder: string): Promise<IdeRemoteSession>;
  cookieFor(port: number): { origin: string; name: string; value: string } | null;
  retain(): () => void;
}

let current: RemoteIdeHost | null = null;

export function setRemoteIdeHost(host: RemoteIdeHost | null): void {
  current = host;
}

/** Null when this build cannot host the IDE (for example the Mac App Store edition). */
export function getRemoteIdeHost(): RemoteIdeHost | null {
  return current;
}

export interface RemoteIdeHostDeps {
  inspect(): Promise<{ state: "missing" | "invalid" | "verified"; executable?: string }>;
  standaloneActive(): boolean;
  openRemote(engineNode: string, folder: string): Promise<IdeRemoteSession>;
  cookieFor(port: number): ReturnType<RemoteIdeHost["cookieFor"]>;
  retainRemote(): () => void;
}

export function createRemoteIdeHost(deps: RemoteIdeHostDeps): RemoteIdeHost {
  return {
    async open(folder) {
      if (!path.isAbsolute(folder)) throw new Error("TOOL_RUNTIME_SOURCE");
      const info = await stat(folder).catch(() => null);
      if (!info?.isDirectory()) throw new Error("TOOL_RUNTIME_SOURCE");
      const installed = await deps.inspect();
      if (installed.state !== "verified" || !installed.executable)
        throw new Error("TOOL_RUNTIME_MISSING");
      // The standalone window owns the shared data roots; never close it for a viewer.
      if (deps.standaloneActive()) throw new Error("IDE_WINDOW_OPEN");
      return deps.openRemote(installed.executable, folder);
    },
    cookieFor: (port) => deps.cookieFor(port),
    retain: () => deps.retainRemote(),
  };
}
