import type { AppStreamClient } from "./browser-channel";
import type { ClientPreviewBridge } from "./contracts";
import {
  observeAppSender,
  matchesAppSender,
  type createBlockedAppSenders,
} from "./blocked-senders";

export type StreamSafetyClient = AppStreamClient &
  Pick<ClientPreviewBridge, "senderSafety" | "setSenderBlocked" | "onSafetyChanged">;

/** Hosted viewing owns different transports, but applies the same recipient choice. */
export function protectAppStreamClient(
  client: AppStreamClient,
  blocks: ReturnType<typeof createBlockedAppSenders>,
): StreamSafetyClient {
  interface Identity {
    serverId: string;
    daemonPublicKeyB64?: string;
  }
  const identity = (id: string): Identity => {
    const saved = client.connections().find((entry) => entry.connectionId === id);
    if (!saved?.serverId) throw new Error("PREVIEW_ACCESS_DENIED");
    return { serverId: saved.serverId, daemonPublicKeyB64: saved.daemonPublicKeyB64 };
  };
  const allow = async (sender: Identity) => {
    if (await blocks.blocked(sender.serverId, sender.daemonPublicKeyB64))
      throw new Error("PREVIEW_ACCESS_DENIED");
  };
  const sessions = new Set<{ sender: Identity; close: () => Promise<void> }>();
  const admit = async <T extends { close(): void | Promise<void> }>(
    id: string,
    open: () => Promise<T>,
  ) => {
    const sender = identity(id);
    const admission = observeAppSender(blocks, sender.serverId, sender.daemonPublicKeyB64);
    let session: T;
    try {
      await admission.check();
      session = await open();
    } catch (error) {
      admission.close();
      throw error;
    }
    let retired = false;
    let off: (() => void) | undefined;
    const retire = () => {
      retired = true;
      off?.();
      admission.close();
    };
    const close = async () => {
      retire();
      try {
        await session.close();
      } catch {
        throw new Error("PREVIEW_STOP_FAILED");
      }
      sessions.delete(owner);
    };
    const owner = { sender, close };
    const check = async () => {
      if (retired) throw new Error("PREVIEW_ACCESS_DENIED");
      await allow(sender);
    };
    const call = async <R>(operation: () => Promise<R>): Promise<R> => {
      try {
        await check();
        const value = await operation();
        await check();
        return value;
      } catch (error) {
        await close();
        throw error;
      }
    };
    sessions.add(owner);
    try {
      await admission.check();
      await check();
    } catch (error) {
      await close();
      throw error;
    }
    off = blocks.subscribe(() => {
      void admission
        .check()
        .catch(() => close())
        .catch(() => undefined);
    });
    return { session, call, check, close, retire };
  };
  return {
    ...client,
    refreshLinks: () => client.refreshLinks(allow),
    onSafetyChanged: blocks.subscribe,
    async senderSafety(id) {
      const sender = identity(id);
      return {
        serverId: sender.serverId,
        blocked: await blocks.blocked(sender.serverId, sender.daemonPublicKeyB64),
      };
    },
    async setSenderBlocked({ connectionId, blocked }) {
      const sender = identity(connectionId);
      if (!blocked) return blocks.unblock(sender.serverId, sender.daemonPublicKeyB64);
      const saved = client.connections().find((entry) => entry.connectionId === connectionId)!;
      await blocks.block({ ...sender, label: saved.label });
      const results = await Promise.allSettled(
        [...sessions]
          .filter(({ sender: current }) =>
            matchesAppSender(current, sender.serverId, sender.daemonPublicKeyB64),
          )
          .map((entry) => entry.close()),
      );
      if (results.some((result) => result.status === "rejected"))
        throw new Error("PREVIEW_STOP_FAILED");
    },
    async enroll(input) {
      await allow(input.offer);
      const result = await client.enroll(input);
      await allow(input.offer);
      return result;
    },
    async enrollTeam(input) {
      await allow(input.offer);
      const result = await client.enrollTeam(input);
      await allow(input.offer);
      return result;
    },
    async open(id) {
      const guard = await admit(id, () => client.open(id));
      const session = guard.session;
      return {
        ...session,
        close: guard.close,
        sendInput: (event) => guard.call(() => session.sendInput(event)),
        sendSignal: (signal) => guard.call(() => session.sendSignal(signal)),
        onSignal: (listener) =>
          session.onSignal((signal) => {
            void guard
              .check()
              .then(() => listener(signal))
              .catch(() => guard.close())
              .catch(() => undefined);
          }),
      };
    },
    async openRendered(id, signal) {
      const guard = await admit(id, () => client.openRendered(id, signal));
      const session = guard.session;
      return {
        ...session,
        close: guard.close,
        frame: () => guard.call(() => session.frame()),
        input: (event) => guard.call(() => session.input(event)),
        ...(session.authentication
          ? {
              authentication: {
                control: (...args) => guard.call(() => session.authentication!.control(...args)),
              },
            }
          : {}),
      };
    },
    async openBuildDownloads(id, signal) {
      const guard = await admit(id, () => client.openBuildDownloads(id, signal));
      return {
        ...guard.session,
        close: guard.close,
        read: (...args) => guard.call(() => guard.session.read(...args)),
      };
    },
    async openNative(id, signal) {
      const guard = await admit(id, () => client.openNative(id, signal));
      const session = guard.session;
      return {
        ...session,
        get videoStream() {
          return session.videoStream;
        },
        capture: (input) => guard.call(() => session.capture(input)),
        input: (input) => guard.call(() => session.input(input)),
        ...(session.keepRunning
          ? { keepRunning: () => guard.call(() => session.keepRunning!()) }
          : {}),
        close: () => {
          void guard.close().catch(() => undefined);
        },
      };
    },
  };
}
