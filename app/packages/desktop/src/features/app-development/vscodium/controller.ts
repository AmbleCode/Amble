import type { IdeAction, IdeRuntime, IdeSnapshot } from "./types.js";

export interface IdeDependencies {
  version: string;
  downloadBytes: number | null;
  inspect(): Promise<{ state: "missing" | "invalid" | "verified"; executable?: string }>;
  prepare(signal: AbortSignal, progress: (bytes: number) => void): Promise<string>;
  confirmInstall(): Promise<boolean>;
  chooseFolder(): Promise<string | null>;
  confirmRemove(): Promise<boolean>;
  confirmStop(): Promise<boolean>;
  remove(): Promise<void>;
  /** Blocks the embedded engine from starting until released; null while it is in use. */
  holdViewEngine(): (() => void) | null;
  runtime: IdeRuntime;
}

const busy = new Set([
  "checking",
  "confirming",
  "downloading",
  "verifying",
  "starting",
  "stopping",
  "removing",
]);

/** Owns one installation and IDE lifetime. Reads never initiate network or launch work. */
export class IdeController {
  private state: IdeSnapshot;
  private operation: Promise<void> | null = null;
  private cancellation: AbortController | null = null;
  private disposed = false;
  private running = false;

  constructor(private readonly deps: IdeDependencies) {
    this.state = {
      id: "vscodium",
      version: deps.version,
      phase: deps.downloadBytes ? "checking" : "unsupported",
      installed: false,
      downloadedBytes: 0,
      downloadBytes: deps.downloadBytes,
    };
    if (deps.downloadBytes) this.launch(() => this.inspect());
  }

  get(): IdeSnapshot {
    return { ...this.state };
  }
  private set(patch: Partial<IdeSnapshot>) {
    if (!this.disposed) this.state = { ...this.state, ...patch };
  }
  private async inspect(): Promise<string | null> {
    const result = await this.deps.inspect();
    const phases = { verified: "installed", missing: "available", invalid: "failed" } as const;
    this.set({
      installed: result.state === "verified",
      phase: phases[result.state],
      code: result.state === "invalid" ? "TOOL_RUNTIME_CORRUPT" : undefined,
    });
    return result.executable ?? null;
  }
  private launch(task: () => Promise<unknown>) {
    this.operation = Promise.resolve()
      .then(task)
      .then(() => undefined)
      .catch((error: unknown) => {
        const code =
          error instanceof Error && /^TOOL_RUNTIME_[A-Z_]+$/.test(error.message)
            ? error.message
            : "TOOL_RUNTIME_SETUP";
        this.set({ phase: "failed", code });
      })
      .finally(() => {
        this.operation = null;
        this.cancellation = null;
      });
  }
  request(action: IdeAction): IdeSnapshot {
    if (action === "get" || this.disposed || this.state.phase === "unsupported") return this.get();
    if (action === "cancel") {
      this.cancellation?.abort();
      return this.get();
    }
    // A running engine is never stopped in order to delete it.
    if (action === "remove" && (this.running || ["starting", "running"].includes(this.state.phase)))
      return this.refuseRemoval();
    if (this.operation || busy.has(this.state.phase)) return this.get();
    if (action === "install" && !this.state.installed) {
      this.set({ phase: "confirming", code: undefined, downloadedBytes: 0 });
      this.launch(async () => {
        if (!(await this.deps.confirmInstall()) || this.disposed) {
          this.set({ phase: "available" });
          return;
        }
        // A damaged download is never reused, so installing again has to clear it first.
        if ((await this.deps.inspect()).state === "invalid") await this.deps.remove();
        const cancellation = new AbortController();
        this.cancellation = cancellation;
        this.set({ phase: "downloading" });
        try {
          await this.deps.prepare(cancellation.signal, (bytes) =>
            this.set({
              downloadedBytes: bytes,
              phase: bytes >= this.state.downloadBytes! ? "verifying" : "downloading",
            }),
          );
          this.set({ phase: "installed", installed: true, code: undefined });
        } catch (error) {
          if (cancellation.signal.aborted) this.set({ phase: "available", code: undefined });
          else throw error;
        }
      });
    } else if (action === "open" && this.state.installed && this.state.phase !== "running") {
      this.set({ phase: "starting", code: undefined });
      this.launch(async () => {
        const folder = await this.deps.chooseFolder();
        if (!folder || this.disposed) {
          this.set({ phase: "installed" });
          return;
        }
        const result = await this.deps.inspect();
        if (result.state !== "verified" || !result.executable) {
          this.set({ installed: false });
          throw new Error("TOOL_RUNTIME_CORRUPT");
        }
        if (this.disposed) return;
        let exited = false;
        await this.deps.runtime.open(result.executable, folder, (error) => {
          exited = true;
          if (!error) this.running = false;
          this.set({
            phase: error ? "failed" : "installed",
            code: error ? "TOOL_RUNTIME_SETUP" : undefined,
          });
        });
        if (!this.disposed && !exited) {
          this.running = true;
          this.set({ phase: "running" });
        }
      });
    } else if (action === "stop" && this.state.phase === "running") {
      this.set({ phase: "stopping", code: undefined });
      this.launch(async () => {
        if (!(await this.deps.confirmStop()) || this.disposed) {
          this.set({ phase: this.running ? "running" : "installed" });
          return;
        }
        await this.deps.runtime.stop();
        this.running = false;
        this.set({ phase: "installed" });
      });
    } else if (action === "remove") {
      const release = this.deps.holdViewEngine();
      if (!release) return this.refuseRemoval();
      this.set({ phase: "removing", code: undefined });
      this.launch(async () => {
        try {
          if (!(await this.deps.confirmRemove()) || this.disposed) {
            this.set({ phase: this.state.installed ? "installed" : "available" });
            return;
          }
          await this.deps.remove();
          this.set({ phase: "available", installed: false, downloadedBytes: 0 });
        } finally {
          release();
        }
      });
    }
    return this.get();
  }
  private refuseRemoval(): IdeSnapshot {
    this.set({ code: "IDE_IN_USE" });
    return this.get();
  }
  /** The standalone IDE window owns the shared data roots right now. */
  standaloneActive(): boolean {
    return !this.disposed && (this.running || this.state.phase === "starting");
  }

  /**
   * Releases the standalone window before the embedded page starts. A declined
   * close leaves it running and returns false, so the caller must not start a
   * second engine against the same data roots.
   */
  async stopForEmbeddedPage(): Promise<boolean> {
    if (this.disposed) return true;
    if (!this.running && this.state.phase !== "starting") return true;
    if (this.state.phase === "running") this.request("stop");
    await this.operation?.catch(() => {});
    return !this.running && this.state.phase !== "running" && this.state.phase !== "starting";
  }

  async close() {
    this.disposed = true;
    this.cancellation?.abort();
    await this.deps.runtime.stop();
    await this.operation;
    await this.deps.runtime.stop();
  }
}
