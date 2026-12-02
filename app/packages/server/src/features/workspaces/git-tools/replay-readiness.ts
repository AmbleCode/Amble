import { ReplayJournal } from "./replay-journal.js";
import {
  installedReplayEditorRuntime,
  qualifyReplayEditorRuntime,
  validateReplayEditorRuntime,
  type TrustedReplayEditorRuntime,
} from "./replay-editor.js";
import { replayRuntimeIdentity } from "./replay-self-node.js";

export interface ReplayReadinessPorts {
  home: string;
  signal: AbortSignal;
  authorize(): Promise<boolean>;
  gitVersion(signal: AbortSignal): Promise<string>;
  trustedRuntime?(): Promise<TrustedReplayEditorRuntime>;
  changed?(available: boolean): void;
}
/** Implementation readiness only; selected repository and paths retain their own admission. */
export class ReplayReadiness {
  private settled = false;
  private pending?: Promise<boolean>;
  private sealed?: TrustedReplayEditorRuntime;
  private readonly lifetime = new AbortController();
  private readonly abort = () => {
    this.lifetime.abort();
    this.update(false);
  };
  constructor(private readonly ports: ReplayReadinessPorts) {
    ports.signal.addEventListener("abort", this.abort, { once: true });
    if (ports.signal.aborted) this.abort();
  }
  get available() {
    return this.settled && !this.lifetime.signal.aborted;
  }
  private update(value: boolean) {
    const changed = this.settled !== value;
    this.settled = value;
    if (changed)
      try {
        this.ports.changed?.(value);
      } catch {
        /* transport refresh does not grant or revoke execution */
      }
  }
  private async admit() {
    if (
      this.lifetime.signal.aborted ||
      !(await this.ports.authorize()) ||
      this.lifetime.signal.aborted
    )
      throw new Error("GIT_TOOLS_DENIED");
  }
  refresh(): Promise<boolean> {
    if (this.pending) return this.pending;
    const pending = this.check().finally(() => {
      if (this.pending === pending) this.pending = undefined;
    });
    this.pending = pending;
    return pending;
  }
  private async check(): Promise<boolean> {
    try {
      await this.admit();
      // Electron needs an injected trusted package owner; the default remains unavailable.
      const electron = !!process.versions.electron;
      if (process.release.name !== "node" || (electron && !this.ports.trustedRuntime))
        throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const factory = this.ports.trustedRuntime ?? installedReplayEditorRuntime;
      const candidate = await this.currentOwner(factory);
      if (
        candidate.loader ||
        candidate.selfNode?.kind !== (electron ? "electron" : "node") ||
        (electron
          ? !candidate.selfNode.entry.archive || !candidate.verifyArchiveEntry
          : !!candidate.selfNode.entry.archive)
      )
        throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      await this.admit();
      await validateReplayEditorRuntime(async () => candidate);
      await this.admit();
      await new ReplayJournal(this.ports.home).assertStorage();
      await this.admit();
      const version = await this.ports.gitVersion(this.lifetime.signal);
      await this.admit();
      const match = /git version (\d+)\.(\d+)/.exec(version);
      if (!match || Number(match[1]) < 2 || (Number(match[1]) === 2 && Number(match[2]) < 45))
        throw new Error("GIT_TOOLS_REPLAY_GIT_VERSION_UNSUPPORTED");
      this.sealed = candidate;
      this.update(true);
      return true;
    } catch {
      this.update(false);
      return false;
    }
  }
  private async currentOwner(
    factory: () => Promise<TrustedReplayEditorRuntime>,
  ): Promise<TrustedReplayEditorRuntime> {
    const current = await qualifyReplayEditorRuntime(factory);
    if (
      this.sealed?.selfNode &&
      (!current.selfNode ||
        replayRuntimeIdentity(current.selfNode) !== replayRuntimeIdentity(this.sealed.selfNode))
    )
      throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    return this.sealed ?? current;
  }
  async trustedRuntime(): Promise<TrustedReplayEditorRuntime> {
    try {
      await this.admit();
      if (!this.available && !(await this.refresh()))
        throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      const runtime = await this.currentOwner(
        this.ports.trustedRuntime ?? installedReplayEditorRuntime,
      );
      await validateReplayEditorRuntime(async () => runtime);
      await new ReplayJournal(this.ports.home).assertStorage();
      await this.admit();
      return {
        ...runtime,
        selfNode: runtime.selfNode ? structuredClone(runtime.selfNode) : undefined,
        loader: runtime.loader ? { ...runtime.loader } : undefined,
      };
    } catch (error) {
      this.update(false);
      throw error;
    }
  }
  async dispose() {
    this.abort();
    this.ports.signal.removeEventListener("abort", this.abort);
    await this.pending;
    this.sealed = undefined;
  }
}
