import {
  pullPinnedOllamaModel,
  type OllamaPullProgress,
  type PinnedOllamaModel,
} from "../../../integrations/local-models/index.js";

export type ManagedModelPhase = "checking" | "downloading" | "verified" | "cancelled" | "failed";
export interface ManagedModelJob {
  modelId: string;
  phase: ManagedModelPhase;
  message: string;
  completedBytes: number;
  totalBytes: number;
  code: string | null;
}

export interface ManagedModelDependencies {
  models: readonly PinnedOllamaModel[];
  /** null when the user's Ollama storage volume cannot be identified. */
  availableBytes(): Promise<number | null>;
  /** Probe the user's local Ollama service; never accept a client-supplied URL. */
  runnerEndpoint(): Promise<string | null>;
  pull?: typeof pullPinnedOllamaModel;
}

/** One host-authorized acquisition at a time through the user's local Ollama.
 * A client must confirm the exact model, license and size; inspection never downloads. */
export class ManagedLocalModelAcquisition {
  private active?: { owner: string; abort: AbortController; done: Promise<void> };
  private readonly jobs = new Map<string, ManagedModelJob>();
  private closed = false;

  constructor(private readonly deps: ManagedModelDependencies) {}

  get(owner: string): ManagedModelJob | null {
    const job = this.jobs.get(owner);
    return job ? { ...job } : null;
  }

  start(input: {
    owner: string;
    modelId: string;
    confirmedLicense: string;
    confirmedDownloadBytes: number;
  }): ManagedModelJob {
    if (this.closed) throw new Error("LOCAL_MODEL_CLOSED");
    if (this.active) throw new Error("LOCAL_MODEL_BUSY");
    const model = this.deps.models.find((entry) => entry.id === input.modelId);
    if (!model) throw new Error("LOCAL_MODEL_UNAPPROVED");
    if (
      input.confirmedLicense !== model.license ||
      input.confirmedDownloadBytes !== model.downloadBytes
    )
      throw new Error("LOCAL_MODEL_CONFIRMATION_CHANGED");
    const job: ManagedModelJob = {
      modelId: model.id,
      phase: "checking",
      message: "Checking this computer…",
      completedBytes: 0,
      totalBytes: model.downloadBytes,
      code: null,
    };
    const abort = new AbortController();
    this.jobs.set(input.owner, job);
    const active = { owner: input.owner, abort, done: Promise.resolve() };
    this.active = active;
    active.done = this.run(model, job, abort.signal).finally(() => {
      if (this.active === active) this.active = undefined;
    });
    return { ...job };
  }

  cancel(owner: string): ManagedModelJob | null {
    if (this.active?.owner === owner) this.active.abort.abort();
    return this.get(owner);
  }

  async cancelActive(): Promise<void> {
    const active = this.active;
    active?.abort.abort();
    await active?.done;
  }

  forget(owner: string): void {
    this.cancel(owner);
    this.jobs.delete(owner);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.active?.abort.abort();
    await this.active?.done;
    this.jobs.clear();
  }

  private async run(model: PinnedOllamaModel, job: ManagedModelJob, signal: AbortSignal) {
    try {
      const endpoint = await this.deps.runnerEndpoint();
      if (!endpoint) throw new Error("LOCAL_MODEL_RUNNER_UNAVAILABLE");
      signal.throwIfAborted();
      // Pull may create temporary blobs and Ollama needs working room. Check a full
      // additional artifact plus 1 GiB instead of promising exact disk consumption.
      const required = model.downloadBytes * 2 + 1024 ** 3;
      const free = await this.deps.availableBytes();
      if (free !== null && free < required) throw new Error("LOCAL_MODEL_DISK_SPACE");
      signal.throwIfAborted();
      job.phase = "downloading";
      job.message = "Downloading and verifying model…";
      await (this.deps.pull ?? pullPinnedOllamaModel)(model, {
        endpoint,
        signal,
        onProgress: (progress: OllamaPullProgress) => {
          if (signal.aborted) return;
          job.message = progress.status;
          job.completedBytes = progress.completedBytes;
          if (progress.totalBytes > 0) job.totalBytes = progress.totalBytes;
        },
      });
      signal.throwIfAborted();
      job.phase = "verified";
      job.message = "Model verified on this computer.";
    } catch (error) {
      job.phase = signal.aborted ? "cancelled" : "failed";
      job.code = signal.aborted
        ? "LOCAL_MODEL_CANCELLED"
        : error instanceof Error && /^LOCAL_MODEL_[A-Z_]+$/.test(error.message)
          ? error.message
          : "LOCAL_MODEL_FAILED";
      job.message = signal.aborted
        ? "Download cancelled. Partial Ollama data may remain until Ollama cleans it up."
        : "Model setup could not finish. Check this computer and try again.";
    }
  }
}
