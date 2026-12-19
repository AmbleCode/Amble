import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { withTimeout } from "../../../utils/promise-timeout.js";
import type {
  PrepareProviderInstructions,
  PreparedProviderInstructions,
} from "./copilot-instructions.js";
import { providerInstructionDelivery, type ProviderInstructionDelivery } from "./report.js";

/** Owns session-scoped provider instruction preparation, close waiting, and cleanup. */
export class ProviderInstructionSessionLifecycle {
  private prepared: PreparedProviderInstructions | null = null;
  private processClosed: Promise<void> | null = null;
  private closePromise: Promise<void> | null = null;
  private disposal: Promise<void> | null = null;

  constructor(
    private readonly options: {
      prepare?: PrepareProviderInstructions;
      logger: { warn(message: string): void };
    },
  ) {}

  get args(): readonly string[] {
    return this.prepared?.args ?? [];
  }

  get env(): Readonly<Record<string, string>> | undefined {
    return this.prepared?.env;
  }

  get sessionMeta(): Readonly<Record<string, unknown>> | undefined {
    return this.prepared?.sessionMeta;
  }

  get report(): ProviderInstructionDelivery {
    return (
      this.prepared?.report ??
      providerInstructionDelivery("unsupported", "PROVIDER_INSTRUCTIONS_UNSUPPORTED")
    );
  }

  get hasPending(): boolean {
    return this.prepared !== null;
  }

  async prepare(input: Parameters<PrepareProviderInstructions>[0]): Promise<void> {
    if (!this.options.prepare) return;
    this.prepared = await this.options.prepare(input);
  }

  observeProcessClose(
    child: ChildProcessWithoutNullStreams,
    existing?: Promise<void>,
  ): Promise<void> {
    if (existing) {
      this.processClosed = existing;
      return existing;
    }
    const prepared = this.prepared;
    const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
    // This remains the cleanup owner even if initialization failed and shutdown
    // timed out before returning a session. Keep closure independent of cleanup
    // failure so an explicit close can retry removing an already-closed resource.
    void closed
      .then(() => this.disposePrepared(prepared))
      .catch(() =>
        this.options.logger.warn(
          "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED: Temporary provider instructions could not be removed.",
        ),
      );
    this.processClosed = closed;
    return closed;
  }

  assertTerminated(result: unknown): void {
    if (
      result === "kill-timeout" &&
      this.prepared?.report.channel === "native-custom-instruction-directory"
    ) {
      throw new Error(
        "PROVIDER_INSTRUCTIONS_SHUTDOWN_PENDING: Copilot is still closing. Retry closing the session.",
      );
    }
  }

  async dispose(child: ChildProcessWithoutNullStreams | null): Promise<void> {
    if (!this.prepared) return;
    if (
      child &&
      this.processClosed &&
      this.prepared.report.channel === "native-custom-instruction-directory"
    ) {
      await withTimeout(
        this.processClosed,
        2_000,
        "PROVIDER_INSTRUCTIONS_SHUTDOWN_PENDING: Copilot output is still closing. Retry closing the session.",
      );
    }
    await this.disposePrepared();
  }

  async runClose(closeRuntime: () => Promise<void>): Promise<void> {
    if (this.closePromise) return this.closePromise;
    const closing = Promise.resolve().then(closeRuntime);
    this.closePromise = closing;
    try {
      await closing;
    } catch (error) {
      this.closePromise = null;
      throw error;
    }
  }

  private async disposePrepared(prepared = this.prepared): Promise<void> {
    if (!prepared) return;
    const disposal = this.disposal ?? Promise.resolve().then(() => prepared.dispose());
    this.disposal = disposal;
    try {
      await disposal;
      if (this.prepared === prepared) this.prepared = null;
    } finally {
      if (this.disposal === disposal) this.disposal = null;
    }
  }
}
