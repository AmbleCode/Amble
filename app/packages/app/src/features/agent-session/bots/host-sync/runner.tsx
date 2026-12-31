import { useEffect, useMemo } from "react";
import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";
import { BotCapabilityPolicySchema, BotDocumentSchema } from "@getpaseo/protocol/bots";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeSnapshot,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { DotsRepository } from "../repository";
import { sendCapabilityDefaults } from "./capability-defaults";
import { useBotExtrasSync } from "./extras";
import { createHostSyncController, type HostSyncCache } from "./controller";
import { useHostLinks, type HostLink } from "./links";
import { adoptionPorts, loadOwnership, ownerFor } from "./ownership-storage";

const ids = z.array(z.string().min(1).max(120)).max(512);
const CacheSchema = z.strictObject({
  generation: z.number().int().safe().nonnegative(),
  document: BotDocumentSchema,
  tracked: z.strictObject({ bots: ids, spaces: ids, projects: ids, chats: ids }),
  migrated: z.boolean(),
});
const storageKey = (serverId: string) => `amble-bot-host-sync-v1:${serverId}`;
/** Kept apart from the record, which earlier releases read strictly. */
const SeenSchema = CacheSchema.shape.tracked;

function storagePorts(serverId: string, repository: DotsRepository) {
  const key = storageKey(serverId);
  return {
    async load() {
      await loadOwnership(storageKey);
      const raw = await AsyncStorage.getItem(key);
      if (raw && raw.length > 4_000_000) throw new Error("BOTS_LIMIT");
      if (!raw) return null;
      const cache = CacheSchema.parse(JSON.parse(raw));
      const seen = await AsyncStorage.getItem(`${key}:seen`);
      return seen ? { ...cache, seen: SeenSchema.parse(JSON.parse(seen)) } : cache;
    },
    async save({ seen, ...cache }: HostSyncCache) {
      await AsyncStorage.setItem(key, JSON.stringify(CacheSchema.parse(cache)));
      if (seen) await AsyncStorage.setItem(`${key}:seen`, JSON.stringify(SeenSchema.parse(seen)));
    },
    async backup() {
      await repository.flush();
      if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
      // A separate device copy survives migration/conflict resolution and a lost acknowledgement.
      const backupKey = `${key}:device-backup`;
      if ((await AsyncStorage.getItem(backupKey)) === null)
        await AsyncStorage.setItem(backupKey, JSON.stringify(repository.getSnapshot().data));
    },
  };
}

/** What this device last told this computer about the Bots defaults. */
function defaultsPorts(serverId: string) {
  const key = `amble-bot-capability-defaults-v1:${serverId}`;
  return {
    async loadSent() {
      const raw = await AsyncStorage.getItem(key);
      const parsed = raw ? BotCapabilityPolicySchema.safeParse(JSON.parse(raw)) : null;
      return parsed?.success ? parsed.data : null;
    },
    saveSent: (policy: z.infer<typeof BotCapabilityPolicySchema>) =>
      AsyncStorage.setItem(key, JSON.stringify(policy)),
  };
}

type HostClient = NonNullable<ReturnType<typeof useHostRuntimeSnapshot>>["client"];

/** Whether this exact connection is still live, owned by this person and advertising Bots sync. */
function linkIsCurrent(serverId: string, client: HostClient, epoch: number): boolean {
  const now = getHostRuntimeStore().getSnapshot(serverId);
  const live = useSessionStore.getState().sessions[serverId];
  return (
    now?.client === client &&
    now.connectionEpoch === epoch &&
    isHostRuntimeConnected(now) &&
    live?.client === client &&
    live.serverInfo?.permissions?.includes("daemon.manage") === true &&
    live.serverInfo.features?.botSync === true
  );
}

function linkKind(input: {
  linkable: boolean;
  online: boolean;
  hasPermissions: boolean;
  owner: boolean;
}): HostLink["kind"] {
  if (input.linkable) return "linked";
  if (!input.online) return "offline";
  if (!input.hasPermissions) return "checking";
  return input.owner ? "unsupported" : "viewer";
}

/** Tells a computer that applies them which Bots defaults this device chose. */
function useCapabilityDefaults({
  repository,
  serverId,
  client,
  epoch,
}: {
  repository: DotsRepository;
  serverId: string;
  /** Null while the computer is away, not this person's, or too old to take them. */
  client: HostClient | null;
  epoch: number;
}) {
  useEffect(() => {
    if (!client) return undefined;
    return sendCapabilityDefaults({
      source: repository,
      ...defaultsPorts(serverId),
      current: () => linkIsCurrent(serverId, client, epoch),
      request: (input) => client.bots(input),
    });
  }, [client, epoch, repository, serverId]);
}

/** What one computer's current connection allows. */
function useHostLinkState(serverId: string) {
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((value) => value.sessions[serverId]);
  const client = runtime?.client ?? null;
  const epoch = runtime?.connectionEpoch ?? 0;
  const online = isHostRuntimeConnected(runtime);
  const info = session?.client === client ? session?.serverInfo : null;
  const owner = info?.permissions?.includes("daemon.manage") === true;
  const supported = info?.features?.botSync === true && typeof client?.bots === "function";
  const linkable = !!client && online && owner && supported;
  return { client, epoch, online, info, owner, linkable };
}

/** Decides what this device can do with one computer, and runs the sync when it can. */
function HostLinkRunner({
  repository,
  serverId,
}: {
  repository: DotsRepository;
  serverId: string;
}) {
  const { client, epoch, online, info, owner, linkable } = useHostLinkState(serverId);

  const controller = useMemo(() => {
    if (!linkable || !client) return null;
    return createHostSyncController({
      repository,
      ...storagePorts(serverId, repository),
      serverId,
      owns: ownerFor(serverId),
      adoption: adoptionPorts(serverId, repository),
      current: () => linkIsCurrent(serverId, client, epoch),
      request: (input) => client.bots(input),
    });
    // The link is rebuilt for a new connection; `linkable` already folds in the live checks.
  }, [linkable, client, epoch, repository, serverId]);

  useEffect(() => {
    if (!controller) return undefined;
    void controller.start();
    return () => controller.close();
  }, [controller]);

  useCapabilityDefaults({
    repository,
    serverId,
    client: linkable && info?.features?.botCapabilityDefaults === true ? client : null,
    epoch,
  });

  const keepsExtras = linkable && info?.features?.botExtrasSync === true;
  const extrasRequest = useMemo(
    () =>
      keepsExtras && client
        ? (input: Parameters<typeof client.bots>[0]) =>
            linkIsCurrent(serverId, client, epoch)
              ? client.bots(input)
              : Promise.reject(new Error("BOTS_UNAVAILABLE"))
        : null,
    [keepsExtras, client, epoch, serverId],
  );
  useBotExtrasSync({ serverId, controller, request: extrasRequest });

  const kind = linkKind({ linkable, online, hasPermissions: !!info?.permissions, owner });

  useEffect(() => {
    useHostLinks
      .getState()
      .set(
        serverId,
        kind === "linked" && controller ? { kind, controller } : ({ kind } as HostLink),
      );
  }, [serverId, kind, controller]);
  useEffect(() => () => useHostLinks.getState().clear(serverId), [serverId]);
  return null;
}

/**
 * Links this device's Bots to every connected computer that keeps them, with no choosing. Each
 * link pulls the computer's Bots and pushes later changes. Bots that were on this device before it
 * was linked are not uploaded until the person reviews them (see the panel). Renders nothing.
 */
export function BotsHostLinks({ repository }: { repository: DotsRepository }) {
  const hosts = useHosts();
  return (
    <>
      {hosts.map((host) => (
        <HostLinkRunner key={host.serverId} repository={repository} serverId={host.serverId} />
      ))}
    </>
  );
}
