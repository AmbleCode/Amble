import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { ProviderInstallationHost, ProviderInstallSnapshot } from "./types.js";
import {
  LEGACY_OPENCODE_INSTALL_RECIPE,
  PROVIDER_INSTALL_RECIPES,
  type ProviderInstallRecipe,
} from "./recipes.js";
import { prepareProviderInstallation } from "./prepare.js";
import { providerInstallFailure, type InstallStage } from "./failures.js";
import { probeSystemNode, type SystemNodeProbe, type SystemNodeRuntime } from "./system-node.js";

/** How long a pending Node.js/npm consent question waits before it counts as declined. */
const CONSENT_TIMEOUT_MS = 10 * 60_000;
export interface StartOptions {
  legacyOpenCode?: boolean;
  consentCapable?: boolean;
}
interface ActiveJob {
  owner: string | number;
  job: Job;
  abort: AbortController;
  done: Promise<void>;
  consent?: { resolve: (allowed: boolean) => void; deadline: number };
}

type Job = NonNullable<ProviderInstallSnapshot["job"]>;
export class ProviderInstaller {
  private active?: ActiveJob;
  private readonly results = new Map<string | number, Job>();
  private closed = false;
  private epoch = 0;
  constructor(
    private readonly options: {
      destination: string;
      connect: (serverId: string) => Promise<ProviderInstallationHost>;
      prepare?: (
        destination: string,
        recipe: ProviderInstallRecipe,
        signal: AbortSignal,
        progress: (message: string) => void,
        options?: { systemRuntime?: SystemNodeRuntime },
      ) => ReturnType<typeof prepareProviderInstallation>;
      /** Finds a usable Node.js and npm already on this computer. */
      probe?: (signal: AbortSignal) => Promise<SystemNodeProbe>;
      consentTimeoutMs?: number;
    },
  ) {}
  get(owner: string | number): ProviderInstallSnapshot {
    const stored = this.results.get(owner);
    const pending = this.active?.owner === owner ? this.active.consent : undefined;
    return {
      recipes: PROVIDER_INSTALL_RECIPES.map(({ id, label, version }) => ({ id, label, version })),
      job: stored
        ? {
            ...stored,
            ...(pending
              ? {
                  consent: {
                    kind: "node-install" as const,
                    secondsLeft: Math.max(0, Math.ceil((pending.deadline - Date.now()) / 1000)),
                  },
                }
              : {}),
          }
        : null,
    };
  }
  /**
   * The person's answer to "install Node.js and npm for you?". Applies only to the pending
   * question of this owner's running job for that provider; a late or repeated answer is
   * ignored and the unchanged snapshot is returned.
   */
  respondToConsent(owner: string | number, providerId: string, allowed: boolean) {
    const active = this.active;
    if (active?.owner === owner && active.job.providerId === providerId && active.consent)
      active.consent.resolve(allowed);
    return this.get(owner);
  }
  isBusy(): boolean {
    return this.active !== undefined;
  }
  /**
   * Advances when a job starts and again when it settles. Cached inspections of the installed
   * CLI versions are valid only for one epoch, so a finished install is never hidden by them.
   */
  get changeEpoch(): number {
    return this.epoch;
  }
  async wait(owner: string | number): Promise<void> {
    if (this.active?.owner === owner) await this.active.done;
  }
  start(
    owner: string | number,
    serverId: string,
    providerId: string,
    update = false,
    options?: StartOptions,
  ) {
    if (this.closed || this.active) throw new Error("PROVIDER_INSTALL_BUSY");
    if (options?.legacyOpenCode && (providerId !== "opencode" || !update))
      throw new Error("PROVIDER_INSTALL_UNAVAILABLE");
    const recipe = options?.legacyOpenCode
      ? LEGACY_OPENCODE_INSTALL_RECIPE
      : PROVIDER_INSTALL_RECIPES.find((item) => item.id === providerId);
    if (!recipe) throw new Error("PROVIDER_INSTALL_UNAVAILABLE");
    const job: Job = {
      providerId: recipe.id,
      serverId,
      phase: "installing",
      message: "Checking this computer…",
      code: null,
    };
    const abort = new AbortController();
    this.results.set(owner, job);
    this.epoch += 1;
    // Called by an explicit install action or the host's opted-in update controller.
    const active = { owner, job, abort, done: Promise.resolve() };
    this.active = active;
    active.done = this.run(recipe, job, abort.signal, update, active, options).finally(() => {
      if (this.active === active) this.active = undefined;
      this.epoch += 1;
    });
    return this.get(owner);
  }
  cancel(owner: string | number) {
    if (this.active?.owner === owner && this.active.job.phase !== "activating")
      this.active.abort.abort();
    return this.get(owner);
  }
  forget(owner: string | number) {
    this.cancel(owner);
    this.results.delete(owner);
  }
  async close() {
    this.closed = true;
    this.active?.abort.abort();
    await this.active?.done;
    this.results.clear();
  }
  private async verify(
    host: ProviderInstallationHost,
    recipe: ProviderInstallRecipe,
    update: boolean,
  ) {
    if (!(await host.check(recipe.id))) throw new Error("PROVIDER_INSTALL_CHECK");
    if (!update) return;
    const inspection = await host.inspect?.(recipe.id);
    if (
      inspection?.installedVersion !== recipe.version ||
      ("installationRevision" in recipe &&
        (inspection.source !== "managed" ||
          inspection.installedRevision !== recipe.installationRevision))
    )
      throw new Error("PROVIDER_INSTALL_VERSION_CHECK");
  }
  private async checkOpenCodeUpdate(
    host: ProviderInstallationHost,
    recipe: ProviderInstallRecipe,
  ): Promise<void> {
    const inspection = await host.inspect?.(recipe.id);
    const version = inspection?.installedVersion?.match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (
      (inspection?.source !== "managed" && inspection?.source !== "system") ||
      !version ||
      version.slice(1).some((part) => !Number.isSafeInteger(Number(part))) ||
      Number(version[1]) !== Number(recipe.version.split(".")[0])
    )
      throw new Error("PROVIDER_INSTALL_CONFIG_CHANGED");
  }
  /**
   * The probe runs from the install folder, which does not exist before the first install, and a
   * missing working directory stops every probe command from starting.
   */
  private async probeSystem(): Promise<SystemNodeProbe> {
    await mkdir(this.options.destination, { recursive: true, mode: 0o700 });
    return probeSystemNode({ cwd: this.options.destination });
  }
  /**
   * Uses a system Node.js and npm when one is usable. Otherwise asks the person and waits;
   * returns undefined (Amble's private copy) only after an explicit yes.
   */
  private async chooseRuntime(
    job: Job,
    signal: AbortSignal,
    active: ActiveJob,
  ): Promise<SystemNodeRuntime | undefined> {
    job.runtime = { source: "checking" };
    job.message = "Checking whether npm is installed…";
    const probe = await (this.options.probe ?? (() => this.probeSystem()))(signal);
    signal.throwIfAborted();
    if (probe.status === "usable") {
      job.runtime = {
        source: "system",
        nodeVersion: probe.nodeVersion,
        npmVersion: probe.npmVersion,
        path: probe.npmCli.slice(0, 600),
      };
      job.message = `npm ${probe.npmVersion} found on this computer.`;
      return probe;
    }
    job.runtime = {
      source:
        probe.status === "missing"
          ? "missing"
          : probe.status === "too-old"
            ? "too-old"
            : "unusable",
      ...(probe.status === "too-old"
        ? { nodeVersion: probe.nodeVersion, npmVersion: probe.npmVersion }
        : {}),
    };
    job.message = "Waiting for your OK to install Node.js and npm.";
    const timeout = this.options.consentTimeoutMs ?? CONSENT_TIMEOUT_MS;
    const answer = await new Promise<boolean | "expired">((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        active.consent = undefined;
      };
      const onAbort = () => {
        finish();
        reject(signal.reason);
      };
      const timer = setTimeout(() => {
        finish();
        resolve("expired");
      }, timeout);
      active.consent = {
        deadline: Date.now() + timeout,
        resolve: (value) => {
          finish();
          resolve(value);
        },
      };
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    if (answer === "expired") throw new Error("PROVIDER_INSTALL_NODE_CONSENT_EXPIRED");
    if (!answer) throw new Error("PROVIDER_INSTALL_NODE_DECLINED");
    job.runtime = { ...job.runtime, source: "private" };
    job.message = "Installing Node.js and npm…";
    return undefined;
  }
  private async run(
    recipe: ProviderInstallRecipe,
    job: Job,
    signal: AbortSignal,
    update: boolean,
    active: ActiveJob,
    options?: StartOptions,
  ) {
    let host: ProviderInstallationHost | undefined;
    let prepared: Awaited<ReturnType<typeof prepareProviderInstallation>> | undefined;
    let activating = false;
    let stage: InstallStage = "host";
    try {
      host = await this.options.connect(job.serverId);
      signal.throwIfAborted();
      stage = "check";
      if (update || !(await host.check(recipe.id))) {
        stage = "configuration";
        const expected = await host.configuration(recipe.id);
        if (recipe.id === "opencode" && update) await this.checkOpenCodeUpdate(host, recipe);
        signal.throwIfAborted();
        stage = "prepare";
        // Only a client that can answer the question gets it; others keep the private copy.
        const systemRuntime = options?.consentCapable
          ? await this.chooseRuntime(job, signal, active)
          : undefined;
        prepared = await (this.options.prepare ?? prepareProviderInstallation)(
          this.options.destination,
          recipe,
          signal,
          (message) => {
            job.message = message;
          },
          ...(systemRuntime ? [{ systemRuntime }] : []),
        );
        signal.throwIfAborted();
        job.phase = "activating";
        job.message = "Connecting it to Amble…";
        // Once activation is sent, its outcome may be uncertain; never delete a path the host may use.
        activating = true;
        stage = "activate";
        if (recipe.id === "opencode" && !update) {
          // Keep new managed v2 histories separate from existing shared data.
          // This root survives replacement of the randomly named CLI directory.
          await host.activate(recipe.id, expected, prepared.command, prepared.runtimePath, {
            XDG_DATA_HOME: path.join(this.options.destination, "opencode-v2-data"),
          });
        } else {
          await host.activate(recipe.id, expected, prepared.command, prepared.runtimePath);
        }
        stage = "verify";
        try {
          await this.verify(host, recipe, update);
        } catch (error) {
          // Roll back only after activation definitely returned, and only if the
          // provider override still equals the value we wrote.
          if (await host.rollback?.(recipe.id, expected).catch(() => false)) activating = false;
          throw error;
        }
      }
      job.phase = "installed";
      job.message = "Installed. Checking sign-in…";
    } catch (error) {
      if (prepared && !activating) await prepared.discard().catch(() => {});
      const failure = providerInstallFailure(
        signal.aborted ? new Error("PROVIDER_INSTALL_CANCELLED") : error,
        stage,
      );
      // Saying "Not now" to the Node.js question is a choice, not a failure.
      job.phase =
        signal.aborted ||
        failure.code === "PROVIDER_INSTALL_NODE_DECLINED" ||
        failure.code === "PROVIDER_INSTALL_NODE_CONSENT_EXPIRED"
          ? "cancelled"
          : "error";
      job.code = failure.code;
      job.message = failure.message;
    } finally {
      await host?.close().catch(() => {});
    }
  }
}
