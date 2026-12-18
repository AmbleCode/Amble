import path from "node:path";
import {
  assertHostOperation,
  resolveHostDistribution,
} from "../../host-presence/host-distribution/index.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { ProviderInstaller } from "./installer.js";
import { createProviderInstallationHost, type ProviderInstallConfigStore } from "./host.js";
import type { ProviderInstallSnapshot, ProviderInstallationHost } from "./types.js";
import { LEGACY_OPENCODE_INSTALL_RECIPE, PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import { providerInstallFailure } from "./failures.js";
import type { ManagedProviderCopies } from "../../../server/agent/provider-installation/provider-installations.js";
import { usesLegacyOpenCodeUpdate } from "./update-policy.js";
import {
  AUTOMATIC_UPDATE_OWNER,
  AutomaticProviderUpdates,
  type AutomaticUpdateOptions,
} from "./automatic-updates.js";
import { createFileAutomaticUpdateState } from "./automatic-update-state.js";
import { createPaseoSystemUpdates, type PaseoInstallations } from "./paseo-system-updates.js";

type Inspection = Awaited<ReturnType<NonNullable<ProviderInstallationHost["inspect"]>>>;

/**
 * How long a `--version` inspection of the installed CLIs stays current. An older one still
 * answers status polls while a new inspection runs behind it.
 */
export const PROVIDER_INSPECTION_TTL_MS = 5 * 60_000;

function olderThan(installed: string | null, supported: string): boolean {
  if (!installed || !/^\d+\.\d+\.\d+$/.test(installed) || !/^\d+\.\d+\.\d+$/.test(supported))
    return false;
  const a = installed.split(".").map(Number);
  const b = supported.split(".").map(Number);
  if (a.length !== 3 || b.length !== 3 || [...a, ...b].some((part) => !Number.isSafeInteger(part)))
    return false;
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] < b[index];
  }
  return false;
}

/** What Amble's pinned recipe offers an inspected installation. */
function pinnedUpdate(
  provider: string,
  inspection: Inspection,
  fallback: string,
): { targetVersion: string; updateAvailable: boolean } {
  const fixed = usesLegacyOpenCodeUpdate(provider, inspection.installedVersion)
    ? LEGACY_OPENCODE_INSTALL_RECIPE
    : PROVIDER_INSTALL_RECIPES.find((item) => item.id === provider);
  const targetVersion = fixed?.version ?? fallback;
  const revisionUpdate =
    inspection.source === "managed" &&
    inspection.installedVersion === targetVersion &&
    fixed &&
    "installationRevision" in fixed &&
    (inspection.installedRevision ?? 0) < fixed.installationRevision;
  return {
    targetVersion,
    updateAvailable:
      inspection.source !== "custom" &&
      (olderThan(inspection.installedVersion, targetVersion) ||
        Boolean(revisionUpdate) ||
        inspection.missing === true),
  };
}

/** The job owner of a manual Update on Amble's own copy of a CLI. */
const MANAGED_UPDATE_OWNER = "managed-provider-update";

interface InspectionKey {
  config: unknown;
  epoch: number;
  generation: number;
}

function sameKey(a: InspectionKey, b: InspectionKey): boolean {
  return a.config === b.config && a.epoch === b.epoch && a.generation === b.generation;
}

/** One daemon-wide queue, with session-owned manual jobs and opted-in host updates. */
export class HostProviderInstallation {
  private readonly installer: ProviderInstaller;
  private readonly inspectHost: () => ProviderInstallationHost;
  private readonly destination: string;
  private readonly epochs = new Map<string, number>();
  private readonly pendingUpdates = new Map<string, { providerId: string; epoch: number }>();
  private closed = false;
  private automaticUpdates?: AutomaticProviderUpdates;
  private readonly daemonConfigStore: Pick<DaemonConfigStore, "get">;
  private inspectionGeneration = 0;
  private inspectionCache?: {
    at: number;
    key: InspectionKey;
    inspections: Map<string, Inspection>;
  };
  private inspectionFlight?: {
    key: InspectionKey;
    ids: Set<string>;
    promise: Promise<Map<string, Inspection>>;
  };
  constructor(options: {
    paseoHome: string;
    serverId: string;
    daemonConfigStore: ProviderInstallConfigStore;
    installer?: ProviderInstaller;
    inspectHost?: () => ProviderInstallationHost;
  }) {
    this.serverId = options.serverId;
    this.daemonConfigStore = options.daemonConfigStore;
    this.destination = path.join(options.paseoHome, "provider-tools");
    this.inspectHost =
      options.inspectHost ??
      (() =>
        createProviderInstallationHost(options.daemonConfigStore, undefined, this.destination));
    this.installer =
      options.installer ??
      new ProviderInstaller({
        destination: this.destination,
        connect: async (serverId) => {
          if (serverId !== options.serverId) throw new Error("PROVIDER_INSTALL_HOST_MISMATCH");
          return this.inspectHost();
        },
      });
  }
  private readonly serverId: string;
  /**
   * Managed installs update through the verified pinned recipe; CLIs the person installed update
   * through the provider update, the same one the manual Update button runs.
   */
  startAutomaticUpdates(
    options: AutomaticUpdateOptions & { installations?: PaseoInstallations },
  ): void {
    if (resolveHostDistribution().edition === "mac-app-store-host") return;
    if (this.closed || this.automaticUpdates) return;
    this.automaticUpdates = new AutomaticProviderUpdates({
      ...options,
      ...(options.installations && !options.systemUpdates
        ? { systemUpdates: createPaseoSystemUpdates(options.installations) }
        : {}),
      installer: this.installer,
      serverId: this.serverId,
      stateStore:
        options.stateStore ??
        createFileAutomaticUpdateState(path.join(this.destination, "automatic-updates.json")),
      inspect: () =>
        this.inspectUpdates(this.installer.get(AUTOMATIC_UPDATE_OWNER), { fresh: true }),
    });
  }
  /**
   * Amble's own copies move only to the pinned, verified version. A CLI's own updater treats such
   * a copy as a global npm install: it fails, or installs elsewhere and breaks the copy.
   */
  managedCopies(): ManagedProviderCopies {
    const find = async (provider: string) => {
      const recipe = PROVIDER_INSTALL_RECIPES.find((item) => item.id === provider);
      if (!recipe) return null;
      const host = this.inspectHost();
      try {
        const inspection = await host.inspect!(provider);
        if (inspection.source !== "managed") return null;
        return {
          label: recipe.label,
          installedVersion: inspection.installedVersion,
          ...pinnedUpdate(provider, inspection, recipe.version),
        };
      } finally {
        await host.close();
      }
    };
    return {
      find,
      update: async (provider, signal) => {
        const copy = await find(provider);
        if (!copy) throw new Error("PROVIDER_INSTALL_UNAVAILABLE");
        if (!copy.updateAvailable)
          return {
            status: "succeeded",
            message: `Amble's copy of ${copy.label} is up to date. Newer versions arrive with Amble updates.`,
          };
        const cancel = () => this.cancel(MANAGED_UPDATE_OWNER, provider);
        try {
          await this.start(MANAGED_UPDATE_OWNER, provider, true);
          signal.addEventListener("abort", cancel, { once: true });
          if (signal.aborted) cancel();
          await this.installer.wait(MANAGED_UPDATE_OWNER);
        } catch (error) {
          return { status: "failed", message: providerInstallFailure(error, "check").message };
        } finally {
          signal.removeEventListener("abort", cancel);
        }
        const job = this.installer.get(MANAGED_UPDATE_OWNER).job;
        return job?.phase === "installed"
          ? {
              status: "succeeded",
              message: `${copy.label} is updated to ${copy.targetVersion}. New agents use it; running agents keep theirs until restarted.`,
            }
          : { status: "failed", message: job?.message ?? "The update did not finish." };
      },
    };
  }
  status(owner: string): ProviderInstallSnapshot;
  status(owner: string, includeUpdates: true): Promise<ProviderInstallSnapshot>;
  status(
    owner: string,
    includeUpdates: boolean,
  ): ProviderInstallSnapshot | Promise<ProviderInstallSnapshot>;
  status(
    owner: string,
    includeUpdates = false,
  ): ProviderInstallSnapshot | Promise<ProviderInstallSnapshot> {
    const snapshot = this.installer.get(owner);
    const automaticJob = this.installer.get(AUTOMATIC_UPDATE_OWNER).job;
    if (
      !snapshot.job ||
      automaticJob?.phase === "installing" ||
      automaticJob?.phase === "activating"
    )
      snapshot.job = automaticJob;
    if (!includeUpdates) return snapshot;
    return this.inspectUpdates(snapshot);
  }
  /**
   * Version inspection spawns `--version` for every recipe, so status polls share one result for
   * a short time. The result is valid only for one config object and one installer epoch, is
   * never stored while an install is running, and is dropped by any install action. Decisions
   * that start an install pass `fresh` and always inspect the computer again.
   */
  private async inspectUpdates(
    snapshot: ProviderInstallSnapshot,
    options: { fresh?: boolean } = {},
  ): Promise<ProviderInstallSnapshot> {
    const inspections = await this.readInspections(
      snapshot.recipes.map((recipe) => recipe.id),
      options.fresh === true,
    );
    const recipes = snapshot.recipes.map((recipe) => {
      const inspection = inspections.get(recipe.id)!;
      const { targetVersion, updateAvailable } = pinnedUpdate(
        recipe.id,
        inspection,
        recipe.version,
      );
      return {
        ...recipe,
        version: targetVersion,
        installedVersion: inspection.installedVersion,
        source: inspection.source,
        updateAvailable,
      };
    });
    return { ...snapshot, recipes };
  }
  private inspectionKey(): InspectionKey {
    let config: unknown;
    try {
      config = this.daemonConfigStore.get?.();
    } catch {
      config = {};
    }
    return {
      config,
      epoch: (this.installer as { changeEpoch?: number }).changeEpoch ?? 0,
      generation: this.inspectionGeneration,
    };
  }
  private readInspections(ids: string[], fresh: boolean): Promise<Map<string, Inspection>> {
    const key = this.inspectionKey();
    if (fresh) return this.runInspections(key, ids);
    const cached = this.inspectionCache;
    const known =
      cached && sameKey(cached.key, key) && ids.every((id) => cached.inspections.has(id))
        ? cached
        : undefined;
    if (known && Date.now() - known.at < PROVIDER_INSPECTION_TTL_MS)
      return Promise.resolve(known.inspections);
    const flight = this.inspectionFlight;
    const running =
      flight && sameKey(flight.key, key) && ids.every((id) => flight.ids.has(id))
        ? flight.promise
        : undefined;
    if (!known) return running ?? this.runInspections(key, ids);
    // A failed background inspection leaves the last answer; the next poll tries again.
    if (!running) this.runInspections(key, ids).catch(() => {});
    return Promise.resolve(known.inspections);
  }
  private runInspections(key: InspectionKey, ids: string[]): Promise<Map<string, Inspection>> {
    const busyAtStart = this.installer.isBusy();
    const host = this.inspectHost();
    const promise = Promise.all(ids.map(async (id) => [id, await host.inspect!(id)] as const))
      .then((entries) => {
        const inspections = new Map(entries);
        if (
          !busyAtStart &&
          !this.installer.isBusy() &&
          !this.closed &&
          sameKey(key, this.inspectionKey())
        )
          this.inspectionCache = { at: Date.now(), key, inspections };
        return inspections;
      })
      .finally(() => {
        if (this.inspectionFlight?.promise === promise) this.inspectionFlight = undefined;
        return host.close();
      });
    if (!busyAtStart) this.inspectionFlight = { key, ids: new Set(ids), promise };
    return promise;
  }
  /** Drops cached and in-flight inspections after an install action or revocation. */
  private invalidateInspections(): void {
    this.inspectionGeneration += 1;
    this.inspectionCache = undefined;
    this.inspectionFlight = undefined;
  }
  start(
    owner: string,
    providerId: string,
    update = false,
    consentCapable = false,
  ): ProviderInstallSnapshot | Promise<ProviderInstallSnapshot> {
    assertHostOperation(resolveHostDistribution(), "provider-install");
    if (this.closed) throw new Error("PROVIDER_INSTALL_CLOSED");
    this.invalidateInspections();
    // An older client cannot answer the Node.js question; it never reaches this flag.
    const options = consentCapable ? { consentCapable } : undefined;
    if (!update) return this.installer.start(owner, this.serverId, providerId, false, options);
    const epoch = this.epochs.get(owner) ?? 0;
    if (this.pendingUpdates.has(owner)) throw new Error("PROVIDER_INSTALL_BUSY");
    this.pendingUpdates.set(owner, { providerId, epoch });
    return this.inspectUpdates(this.installer.get(owner), { fresh: true })
      .then((snapshot) => {
        if (this.closed || (this.epochs.get(owner) ?? 0) !== epoch)
          throw new Error("PROVIDER_INSTALL_REVOKED");
        const recipe = snapshot.recipes.find(
          (item) => item.id === providerId && item.updateAvailable,
        );
        if (!recipe) throw new Error("PROVIDER_INSTALL_UPDATE_UNAVAILABLE");
        if (usesLegacyOpenCodeUpdate(providerId, recipe.installedVersion))
          return this.installer.start(owner, this.serverId, providerId, true, {
            legacyOpenCode: true,
            ...options,
          });
        return this.installer.start(owner, this.serverId, providerId, true, options);
      })
      .finally(() => {
        if (this.pendingUpdates.get(owner)?.epoch === epoch) this.pendingUpdates.delete(owner);
      });
  }
  respondToConsent(owner: string, providerId: string, allowed: boolean): ProviderInstallSnapshot {
    assertHostOperation(resolveHostDistribution(), "provider-install");
    if (this.closed) throw new Error("PROVIDER_INSTALL_CLOSED");
    return this.installer.respondToConsent(owner, providerId, allowed);
  }
  cancel(owner: string, providerId: string): ProviderInstallSnapshot {
    this.invalidateInspections();
    if (this.pendingUpdates.get(owner)?.providerId === providerId) {
      this.epochs.set(owner, (this.epochs.get(owner) ?? 0) + 1);
      this.pendingUpdates.delete(owner);
    }
    if (this.installer.get(AUTOMATIC_UPDATE_OWNER).job?.providerId === providerId)
      this.installer.cancel(AUTOMATIC_UPDATE_OWNER);
    if (this.installer.get(owner).job?.providerId === providerId) this.installer.cancel(owner);
    return this.status(owner);
  }
  revoke(owner: string): void {
    this.invalidateInspections();
    this.epochs.set(owner, (this.epochs.get(owner) ?? 0) + 1);
    this.pendingUpdates.delete(owner);
    this.installer.forget(owner);
  }
  async close(): Promise<void> {
    this.closed = true;
    this.invalidateInspections();
    await this.automaticUpdates?.close();
    await this.installer.close();
  }
}
