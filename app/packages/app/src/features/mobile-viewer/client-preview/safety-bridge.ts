import type { ClientPreviewBridge } from "./contracts";
import { sharedAppBlocks } from "./safety-store";
import { matchesAppSender, observeAppSender } from "./blocked-senders";

const protectedBridges = new WeakMap<ClientPreviewBridge, ClientPreviewBridge>();
interface Sender {
  serverId: string;
  daemonPublicKeyB64?: string;
  connectionId: string;
}
const identityKey = (sender: Pick<Sender, "serverId" | "daemonPublicKeyB64">) =>
  sender.daemonPublicKeyB64 ? "key:" + sender.daemonPublicKeyB64 : "id:" + sender.serverId;

/** Recipient protection uses the saved pinned identity; host authorization stays intact. */
export function createSafetyPreviewBridge(
  bridge: ClientPreviewBridge,
  blocks = sharedAppBlocks,
  options?: { singleViewer: boolean },
): ClientPreviewBridge {
  let opening = false;
  const connectionListeners = new Set<() => void>();
  const connectionsChanged = () => {
    for (const listener of connectionListeners) {
      try {
        listener();
      } catch {
        /* A view must not interrupt durable enrollment. */
      }
    }
  };
  const pending = new Set<string>();
  const opened = new Map<string, Sender>();
  const simulators = new Map<string, Sender>();
  let stopWatching: (() => void) | undefined;
  const watchSessions = () => {
    if (!opened.size && !simulators.size) {
      stopWatching?.();
      stopWatching = undefined;
    } else if (!stopWatching) {
      stopWatching = blocks.subscribe((senders) => {
        const active = new Map(
          [...opened.values(), ...simulators.values()].map((sender) => [
            identityKey(sender),
            sender,
          ]),
        );
        void Promise.allSettled(
          [...active].map(async ([key, sender]) => {
            if (pending.has(key)) return;
            const denied = senders
              ? senders.some((entry) =>
                  matchesAppSender(entry, sender.serverId, sender.daemonPublicKeyB64),
                )
              : await blocks.blocked(sender.serverId, sender.daemonPublicKeyB64).catch(() => true);
            if (denied) await closeSender(sender);
          }),
        );
      });
    }
  };
  const requireSender = async (serverId: string, daemonPublicKeyB64?: string) => {
    if (
      pending.has(identityKey({ serverId, daemonPublicKeyB64 })) ||
      (await blocks.blocked(serverId, daemonPublicKeyB64))
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
  };
  const connection = async (connectionId: string): Promise<Sender | undefined> => {
    const saved = (await bridge.connections()).find((entry) => entry.connectionId === connectionId);
    if (!saved?.serverId) return undefined;
    await requireSender(saved.serverId, saved.daemonPublicKeyB64);
    return { connectionId, serverId: saved.serverId, daemonPublicKeyB64: saved.daemonPublicKeyB64 };
  };
  const closeSender = async (sender: Pick<Sender, "serverId" | "daemonPublicKeyB64">) => {
    const matches = (entry: Sender) =>
      matchesAppSender(sender, entry.serverId, entry.daemonPublicKeyB64);
    const results = await Promise.allSettled([
      (async () => {
        if (!bridge.closeSharedConnection) return;
        const saved = await bridge.connections();
        const closeResults = await Promise.allSettled(
          saved
            .filter(
              (entry) =>
                entry.serverId &&
                matchesAppSender(sender, entry.serverId, entry.daemonPublicKeyB64),
            )
            .map((entry) => bridge.closeSharedConnection!(entry.connectionId)),
        );
        if (closeResults.some((result) => result.status === "rejected"))
          throw new Error("PREVIEW_STOP_FAILED");
      })(),
      ...[...opened]
        .filter(([, entry]) => matches(entry))
        .map(async ([viewerId]) => {
          await bridge.close({ viewerId });
          opened.delete(viewerId);
        }),
      ...[...simulators]
        .filter(([, entry]) => matches(entry))
        .map(async ([viewerId]) => {
          await bridge.simulatorClose?.({ viewerId });
          simulators.delete(viewerId);
        }),
    ]);
    watchSessions();
    if (results.some((result) => result.status === "rejected"))
      throw new Error("PREVIEW_STOP_FAILED");
  };
  return {
    ...bridge,
    ...(bridge.updateSavedPairings
      ? {
          updateSavedPairings: async () => {
            const blockedSenders = (await blocks.list()).map(
              ({ serverId, daemonPublicKeyB64 }) => ({ serverId, daemonPublicKeyB64 }),
            );
            await bridge.updateSavedPairings!({ blockedSenders });
            connectionsChanged();
          },
        }
      : {}),
    onSafetyChanged: blocks.subscribe,
    onConnectionsChanged(listener) {
      connectionListeners.add(listener);
      const stop = bridge.onConnectionsChanged?.(listener);
      return () => {
        connectionListeners.delete(listener);
        stop?.();
      };
    },
    ...(bridge.forgetConnection
      ? {
          forgetConnection: async (connectionId) => {
            try {
              await bridge.forgetConnection!(connectionId);
            } finally {
              connectionsChanged();
            }
          },
        }
      : {}),
    ...(bridge.syncAccountGrants
      ? {
          syncAccountGrants: async (input) => {
            try {
              return await bridge.syncAccountGrants!(input);
            } finally {
              connectionsChanged();
            }
          },
        }
      : {}),
    blockedSenders: blocks.list,
    unblockSender: blocks.unblock,
    async senderSafety(connectionId) {
      const saved = (await bridge.connections()).find(
        (entry) => entry.connectionId === connectionId,
      );
      if (!saved?.serverId) return null;
      return {
        serverId: saved.serverId,
        blocked: await blocks.blocked(saved.serverId, saved.daemonPublicKeyB64),
      };
    },
    async setSenderBlocked({ connectionId, blocked }) {
      const saved = (await bridge.connections()).find(
        (entry) => entry.connectionId === connectionId,
      );
      if (!saved?.serverId) throw new Error("PREVIEW_ACCESS_DENIED");
      if (!blocked) return blocks.unblock(saved.serverId, saved.daemonPublicKeyB64);
      const key = identityKey({
        serverId: saved.serverId,
        daemonPublicKeyB64: saved.daemonPublicKeyB64,
      });
      pending.add(key);
      try {
        await blocks.block({
          serverId: saved.serverId,
          label: saved.label,
          daemonPublicKeyB64: saved.daemonPublicKeyB64,
        });
        await closeSender({
          serverId: saved.serverId,
          daemonPublicKeyB64: saved.daemonPublicKeyB64,
        });
      } finally {
        pending.delete(key);
      }
    },
    async connections() {
      return Promise.all(
        (await bridge.connections()).map(async (saved) =>
          Object.assign(
            {},
            saved,
            saved.serverId && (await blocks.blocked(saved.serverId, saved.daemonPublicKeyB64))
              ? { blocked: true as const, icon: null }
              : {},
          ),
        ),
      );
    },
    async enroll(input) {
      await requireSender(input.offer.serverId, input.offer.daemonPublicKeyB64);
      const result = await bridge.enroll(input);
      connectionsChanged();
      await requireSender(input.offer.serverId, input.offer.daemonPublicKeyB64);
      return result;
    },
    async open(input) {
      if (options?.singleViewer && opening) throw new Error("PREVIEW_VIEWER_BUSY");
      opening = true;
      try {
        const sender = input.remote ? undefined : await connection(input.connectionId);
        const admission =
          sender && observeAppSender(blocks, sender.serverId, sender.daemonPublicKeyB64);
        try {
          await admission?.check();
          const result = await bridge.open(input);
          if (sender) {
            opened.set(result.viewerId, sender);
            watchSessions();
            try {
              await admission?.check();
              await requireSender(sender.serverId, sender.daemonPublicKeyB64);
            } catch (error) {
              await bridge.close({ viewerId: result.viewerId }).catch(() => {
                throw new Error("PREVIEW_STOP_FAILED", { cause: error });
              });
              opened.delete(result.viewerId);
              watchSessions();
              throw error;
            }
          }
          return result;
        } finally {
          admission?.close();
        }
      } finally {
        opening = false;
      }
    },
    async close(input) {
      await bridge.close(input);
      opened.delete(input.viewerId);
      watchSessions();
    },
    ...(bridge.enrollTeam
      ? {
          enrollTeam: async (input) => {
            await requireSender(input.offer.serverId, input.offer.daemonPublicKeyB64);
            const result = await bridge.enrollTeam!(input);
            connectionsChanged();
            await requireSender(input.offer.serverId, input.offer.daemonPublicKeyB64);
            return result;
          },
        }
      : {}),
    ...(bridge.appIcon
      ? {
          appIcon: async (input) => {
            const sender = await connection(input.connectionId);
            const admission =
              sender && observeAppSender(blocks, sender.serverId, sender.daemonPublicKeyB64);
            try {
              await admission?.check();
              const icon = await bridge.appIcon!(input);
              await admission?.check();
              return icon;
            } finally {
              admission?.close();
            }
          },
        }
      : {}),
    ...(bridge.simulatorOpen
      ? {
          simulatorOpen: async (input) => {
            const sender =
              "connectionId" in input ? await connection(input.connectionId) : undefined;
            const admission =
              sender && observeAppSender(blocks, sender.serverId, sender.daemonPublicKeyB64);
            try {
              await admission?.check();
              const result = await bridge.simulatorOpen!(input);
              if (sender) {
                simulators.set(input.viewerId, sender);
                watchSessions();
                try {
                  await admission?.check();
                  await requireSender(sender.serverId, sender.daemonPublicKeyB64);
                } catch (error) {
                  try {
                    await bridge.simulatorClose?.({ viewerId: input.viewerId });
                  } catch {
                    throw new Error("PREVIEW_STOP_FAILED");
                  }
                  simulators.delete(input.viewerId);
                  watchSessions();
                  throw error;
                }
              }
              return result;
            } finally {
              admission?.close();
            }
          },
        }
      : {}),
    ...(bridge.simulatorClose
      ? {
          simulatorClose: async (input) => {
            await bridge.simulatorClose!(input);
            simulators.delete(input.viewerId);
            watchSessions();
          },
        }
      : {}),
  };
}

export function protectPreviewBridge(
  bridge: ClientPreviewBridge | undefined,
  options?: { singleViewer: boolean },
) {
  if (!bridge) return undefined;
  let protectedBridge = protectedBridges.get(bridge);
  if (!protectedBridge) {
    protectedBridge = createSafetyPreviewBridge(bridge, sharedAppBlocks, options);
    protectedBridges.set(bridge, protectedBridge);
  }
  return protectedBridge;
}
