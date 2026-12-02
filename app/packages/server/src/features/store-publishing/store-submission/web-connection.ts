import { StoreSubmissionError, STORE_SUBMISSION_CODES } from "./errors.js";
import {
  WEB_ACCOUNT_COMMANDS,
  WEB_NATIVE_ACCOUNT_ENV,
  getWebProviderDefinition,
  inspectWebCliAuth,
  readWebToken,
  type WebProvider,
  type WebReleaseEnvironment,
} from "./web-release.js";

export interface WebSetupState {
  action: "login" | "link";
  status: "running" | "completed" | "failed";
  terminalId: string | null;
  diagnosticCode?: string;
}

export interface WebSetupProcess {
  terminalId: string;
  onExit(listener: (exitCode: number | null) => void): () => void;
  cancel(): void;
}

export type LaunchWebSetup = (input: {
  cwd: string;
  projectCwd: string;
  command: string;
  args: string[];
  name: string;
  env: Record<string, string | undefined>;
}) => Promise<WebSetupProcess>;

interface Job {
  cwd: string;
  state: WebSetupState;
  process: WebSetupProcess;
  timer: ReturnType<typeof setTimeout>;
  unsubscribe: () => void;
}

/** The session owns bounded CLI setup terminals. It never launches a shell or deploys. */
export class WebConnections {
  private readonly jobs = new Map<WebProvider, Job>();
  private readonly busy = new Set<WebProvider>();
  private generation = 0;
  private disposed = false;

  constructor(
    private readonly env: WebReleaseEnvironment,
    private readonly launch: LaunchWebSetup,
    private readonly allowed: () => boolean,
  ) {}

  state(cwd: string, provider: WebProvider): WebSetupState | undefined {
    const job = this.jobs.get(provider);
    return job?.cwd === cwd ? { ...job.state } : undefined;
  }

  revoke(): void {
    this.generation++;
    for (const provider of this.jobs.keys()) this.cancel(provider);
  }

  dispose(): void {
    this.disposed = true;
    this.revoke();
  }

  private cancel(provider: WebProvider): void {
    const job = this.jobs.get(provider);
    if (!job) return;
    this.jobs.delete(provider);
    clearTimeout(job.timer);
    job.unsubscribe();
    if (job.state.status === "running") job.process.cancel();
  }

  private reusableSetup(input: { cwd: string; provider: WebProvider; action: "login" | "link" }) {
    if (this.busy.has(input.provider))
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.webSetupBusy,
        "Provider setup is already starting.",
      );
    const existing = this.jobs.get(input.provider);
    if (existing?.state.status !== "running") return undefined;
    if (existing.cwd === input.cwd && existing.state.action === input.action)
      return { ...existing.state };
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.webSetupBusy,
      "Finish or cancel the current provider setup first.",
    );
  }

  private cancelSetup(cwd: string, provider: WebProvider) {
    const existing = this.jobs.get(provider);
    if (existing && existing.cwd !== cwd)
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.webSetupBusy,
        "Provider setup is open in another project.",
      );
    this.generation++;
    this.cancel(provider);
  }

  async execute(input: {
    cwd: string;
    provider: WebProvider;
    action: "login" | "link" | "cancel";
  }): Promise<WebSetupState | null> {
    if (this.disposed || !this.allowed())
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.webSetupDenied,
        "Publishing and workspace access are required for provider setup.",
      );
    if (input.provider === "replit")
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.notReady,
        "Open Replit to publish from its workspace.",
      );
    if (input.action === "cancel") {
      this.cancelSetup(input.cwd, input.provider);
      return null;
    }
    const existing = this.reusableSetup({ ...input, action: input.action });
    if (existing) return existing;
    this.busy.add(input.provider);
    const action = input.action;
    const generation = this.generation;
    const requireCurrent = () => {
      if (this.disposed || generation !== this.generation || !this.allowed())
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.webSetupDenied,
          "Provider setup was closed or access changed.",
        );
    };
    try {
      const definition = getWebProviderDefinition(input.provider);
      const args = WEB_ACCOUNT_COMMANDS[input.provider][action];
      if (!args)
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.notReady,
          `${definition.label} takes its destination from a file in the project.`,
        );
      const auth = await inspectWebCliAuth(this.env, input.provider);
      requireCurrent();
      const token =
        input.action === "link" && auth !== "authenticated"
          ? readWebToken(this.env, input.cwd, definition)
          : null;
      if (!this.env.homeDir || (input.action === "link" && auth !== "authenticated" && !token))
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.notReady,
          `Sign in to ${definition.label} before choosing a project.`,
        );
      this.cancel(input.provider);
      const process = await this.launch({
        cwd: input.action === "login" ? this.env.homeDir : input.cwd,
        projectCwd: input.cwd,
        command: definition.cliCommand,
        args: [...args],
        name: `${definition.label}: ${input.action === "login" ? "Sign in" : "Choose project"}`,
        env: {
          ...WEB_NATIVE_ACCOUNT_ENV,
          CI: undefined,
          ...(token ? { [definition.tokenVariable]: token } : {}),
        },
      });
      try {
        requireCurrent();
      } catch (error) {
        process.cancel();
        throw error;
      }
      const job: Job = {
        cwd: input.cwd,
        state: { action, status: "running", terminalId: process.terminalId },
        process,
        unsubscribe: () => {},
        timer: setTimeout(() => {
          job.state = {
            action,
            status: "failed",
            terminalId: null,
            diagnosticCode: STORE_SUBMISSION_CODES.webSetupTimeout,
          };
          job.unsubscribe();
          process.cancel();
        }, 5 * 60_000),
      };
      job.timer.unref?.();
      this.jobs.set(input.provider, job);
      job.unsubscribe = process.onExit((code) => {
        clearTimeout(job.timer);
        job.state = {
          action,
          status: code === 0 ? "completed" : "failed",
          terminalId: null,
          ...(code === 0 ? {} : { diagnosticCode: STORE_SUBMISSION_CODES.webSetupFailed }),
        };
      });
      return { ...job.state };
    } finally {
      this.busy.delete(input.provider);
    }
  }
}
