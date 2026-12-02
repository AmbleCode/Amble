import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { ProviderInstaller } from "./installer.js";
import type { ProviderInstallSnapshot } from "./types.js";
import { usesLegacyOpenCodeUpdate } from "./update-policy.js";
import type { AutomaticUpdateStateStore } from "./automatic-update-state.js";
import type { AutomaticProviderUpdateStatus } from "@getpaseo/protocol/messages";

// Session owners are strings. This private owner cannot collide with a remote session.
export const AUTOMATIC_UPDATE_OWNER = -1;
export const AUTOMATIC_UPDATE_INTERVAL_MS = 5 * 60 * 60 * 1000;
const BUSY_RETRY_MS = 60 * 1000;

export interface AutomaticUpdateOptions {
  config: Pick<DaemonConfigStore, "get" | "onChange">;
  onInstalled: (provider: string) => Promise<void>;
  onError: (code: string) => void;
  reportStatus?: (status: AutomaticProviderUpdateStatus) => void;
  stateStore?: AutomaticUpdateStateStore;
  hasRunningSessionsForProvider?: (provider: string) => boolean;
  clock?: () => number;
  /**
   * The manual Update button's path (the provider installation contract) for CLIs the person
   * installed themselves. Without it, system installs use the pinned recipe.
   */
  systemUpdates?: SystemUpdatePath;
}

/** The core update for a user-installed CLI: the provider checks and runs its updater. */
export interface SystemUpdatePath {
  /**
   * `available` only when the provider can update and a check reports a newer version Amble
   * accepts. `blocked` says why no update was started; it is shown in the status.
   */
  available(provider: string): Promise<"available" | "none" | { blocked: string }>;
  update(provider: string): Promise<{ status: "succeeded" | "failed"; message?: string }>;
  /** A manual or automatic core update of any provider is running. */
  busy(): boolean;
}

type Recipe = ProviderInstallSnapshot["recipes"][number];

/** The daemon owns consent, scheduling and disposal, independent of client sessions. */
export class AutomaticProviderUpdates {
  private enabled = false;
  private closed = false;
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly options: AutomaticUpdateOptions & {
      installer: ProviderInstaller;
      serverId: string;
      inspect: () => Promise<ProviderInstallSnapshot>;
    },
  ) {
    this.unsubscribe = options.config.onChange(() => this.sync());
    this.sync();
  }

  private now(): number {
    return this.options.clock ? this.options.clock() : Date.now();
  }

  private sync(): void {
    const enabled = this.options.config.get().autoUpdateProviderClis === true;
    if (this.closed || enabled === this.enabled) return;
    this.enabled = enabled;
    this.generation += 1;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (enabled) {
      this.scheduleInitialCheck();
    } else {
      this.options.installer.cancel(AUTOMATIC_UPDATE_OWNER);
    }
  }

  private scheduleInitialCheck(): void {
    const generation = this.generation;
    const store = this.options.stateStore;
    if (!store) {
      this.schedule(0);
      return;
    }
    void store
      .read()
      .catch(() => null)
      .then((saved) => {
        if (this.closed || !this.enabled || generation !== this.generation) return;
        const lastTime = saved ? new Date(saved.lastCheckedAt).getTime() : Number.NaN;
        const elapsed = this.now() - lastTime;
        this.schedule(
          Number.isFinite(lastTime) && elapsed >= 0 && elapsed < AUTOMATIC_UPDATE_INTERVAL_MS
            ? AUTOMATIC_UPDATE_INTERVAL_MS - elapsed
            : 0,
        );
        return undefined;
      });
  }

  private schedule(delay: number): void {
    if (this.closed || !this.enabled || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.running || this.busy()) {
        this.schedule(BUSY_RETRY_MS);
        return;
      }
      this.running = this.check(this.generation)
        .catch(() => this.options.onError("PROVIDER_AUTO_UPDATE_CHECK_FAILED"))
        .finally(() => {
          this.running = undefined;
          this.schedule(AUTOMATIC_UPDATE_INTERVAL_MS);
        });
    }, delay);
    this.timer.unref?.();
  }

  /** Custom commands, missing CLIs, disabled providers and busy providers stay unchanged. */
  private isCandidate(recipe: Recipe): boolean {
    if (!recipe.installedVersion) return false;
    if (recipe.source !== "managed" && recipe.source !== "system") return false;
    if (this.options.config.get().providers?.[recipe.id]?.enabled === false) return false;
    if (this.options.hasRunningSessionsForProvider?.(recipe.id)) return false;
    return true;
  }

  /**
   * Managed installs and OpenCode v1 use the verified pinned recipe, which only moves forward.
   * Other user-installed CLIs use the core update, the same one the manual Update button runs.
   */
  private usesPaseoPath(recipe: Recipe): boolean {
    return (
      recipe.source === "system" &&
      this.options.systemUpdates !== undefined &&
      !usesLegacyOpenCodeUpdate(recipe.id, recipe.installedVersion)
    );
  }

  private busy(): boolean {
    return this.options.installer.isBusy() || this.options.systemUpdates?.busy() === true;
  }

  /** The core update for a user-installed CLI, when its check allows one. */
  private async runPaseoUpdate(
    provider: string,
    stopped: () => boolean,
  ): Promise<"stop" | "updated" | { message: string } | null> {
    const paseo = this.options.systemUpdates!;
    const decision = await paseo.available(provider).catch(() => "none" as const);
    if (stopped()) return "stop";
    if (typeof decision === "object") return { message: decision.blocked.slice(0, 200) };
    if (decision !== "available") return null;
    if (this.busy()) {
      this.schedule(BUSY_RETRY_MS);
      return "stop";
    }
    const result = await paseo.update(provider).catch((error: unknown) => ({
      status: "failed" as const,
      message: error instanceof Error ? error.message : undefined,
    }));
    if (result.status === "succeeded") {
      await this.options
        .onInstalled(provider)
        .catch(() => this.options.onError("PROVIDER_AUTO_UPDATE_REFRESH_FAILED"));
      return "updated";
    }
    this.options.onError("PROVIDER_AUTO_UPDATE_FAILED");
    return { message: (result.message ?? "PROVIDER_AUTO_UPDATE_FAILED").slice(0, 200) };
  }

  private async check(generation: number): Promise<void> {
    const snapshot = await this.options.inspect();
    let checked = 0;
    const updated: string[] = [];
    const failures: Array<{ provider: string; message: string }> = [];
    const stopped = () => this.closed || !this.enabled || generation !== this.generation;

    for (const recipe of snapshot.recipes) {
      if (stopped()) return;
      if (!this.isCandidate(recipe)) continue;
      checked += 1;
      if (this.usesPaseoPath(recipe)) {
        const outcome = await this.runPaseoUpdate(recipe.id, stopped);
        if (outcome === "stop") return;
        if (outcome === "updated") updated.push(recipe.id);
        else if (outcome) failures.push({ provider: recipe.id, message: outcome.message });
        continue;
      }
      if (!recipe.updateAvailable) continue;
      if (this.busy()) {
        this.schedule(BUSY_RETRY_MS);
        return;
      }
      this.startUpdate(recipe.id, recipe.installedVersion!);
      await this.options.installer.wait(AUTOMATIC_UPDATE_OWNER);
      const outcome = await this.handleInstalledJob(recipe);
      if (outcome === "cancelled") return;
      if (outcome === "updated") updated.push(recipe.id);
      else if (outcome)
        failures.push({
          provider: recipe.id,
          message: outcome.reason ?? "PROVIDER_INSTALL_FAILED",
        });
    }

    const checkTimestamp = new Date(this.now()).toISOString();
    await this.options.stateStore
      ?.recordCheck(checkTimestamp)
      .catch(() => this.options.onError("PROVIDER_AUTO_UPDATE_STATE_FAILED"));
    let result: AutomaticProviderUpdateStatus["result"] = "up_to_date";
    if (failures.length > 0) result = "failed";
    else if (updated.length > 0) result = "updated";
    this.options.reportStatus?.({
      lastCheckedAt: checkTimestamp,
      result,
      checked: Math.min(checked, 10),
      updated: updated.slice(0, 10),
      failures: failures.slice(0, 10),
    });
  }

  private async handleInstalledJob(
    recipe: Recipe,
  ): Promise<"updated" | "cancelled" | { id: string; reason?: string } | null> {
    const job = this.options.installer.get(AUTOMATIC_UPDATE_OWNER).job;
    if (job?.phase === "installed") {
      await this.options
        .onInstalled(recipe.id)
        .catch(() => this.options.onError("PROVIDER_AUTO_UPDATE_REFRESH_FAILED"));
      return "updated";
    }
    if (job?.phase === "error") {
      const reason = job.code ?? "PROVIDER_INSTALL_FAILED";
      this.options.onError(reason);
      return { id: recipe.label ?? recipe.id, reason };
    }
    if (job?.phase === "cancelled") return "cancelled";
    return null;
  }

  private startUpdate(provider: string, version: string): void {
    if (usesLegacyOpenCodeUpdate(provider, version))
      this.options.installer.start(AUTOMATIC_UPDATE_OWNER, this.options.serverId, provider, true, {
        legacyOpenCode: true,
      });
    else
      this.options.installer.start(AUTOMATIC_UPDATE_OWNER, this.options.serverId, provider, true);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.generation += 1;
    this.unsubscribe();
    clearTimeout(this.timer);
    this.options.installer.cancel(AUTOMATIC_UPDATE_OWNER);
    await this.running;
  }
}
