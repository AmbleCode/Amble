import { useEffect, useState, type ReactNode } from "react";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeSnapshot,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { BotLookProvider } from "../look/bot-look-context";
import { useBotLookStore, useRawBotLook } from "./look-store";
import { syncHostBotLook } from "./look-sync";
import { readHostBotLook, writeHostBotLook } from "./look-transport";

/** Retry delays after a computer is unavailable (including an older host without the action). */
export const LOOK_RETRY_DELAYS_MS = [30_000, 120_000, 600_000];
/** A quiet re-read of the computer that is currently shown, so a second device's choice arrives. */
export const LOOK_POLL_MS = 60_000;

type HostClient = NonNullable<ReturnType<typeof useHostRuntimeSnapshot>>["client"];

/**
 * One computer's look. It syncs only on that computer's own live connection: the request goes to
 * one host, the answer is stored under that host's id, and a connection that ended applies
 * nothing. That is what keeps a late answer from becoming another computer's look.
 */
function HostLookLink({ serverId, active }: { serverId: string; active: boolean }) {
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((value) => value.sessions[serverId]);
  const client: HostClient | null = runtime?.client ?? null;
  const epoch = runtime?.connectionEpoch ?? 0;
  const info = session?.client === client ? session?.serverInfo : null;
  const owner = info?.permissions?.includes("daemon.manage") === true;
  const supported = info?.features?.songBotLook === true && typeof client?.songBots === "function";
  const linkable = !!client && isHostRuntimeConnected(runtime) && owner && supported;

  useEffect(() => {
    if (!linkable || !client) return undefined;
    let closed = false;
    let running = false;
    let again = false;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    const current = () => {
      if (closed) return false;
      const now = getHostRuntimeStore().getSnapshot(serverId);
      const live = useSessionStore.getState().sessions[serverId];
      return (
        now?.client === client &&
        now.connectionEpoch === epoch &&
        isHostRuntimeConnected(now) &&
        live?.client === client &&
        live.serverInfo?.permissions?.includes("daemon.manage") === true &&
        live.serverInfo.features?.songBotLook === true
      );
    };
    const run = async () => {
      if (closed || !current()) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      clearTimeout(retry);
      const result = await syncHostBotLook(serverId, {
        read: () => readHostBotLook(client),
        write: (look) => writeHostBotLook(client, look),
        current,
      });
      running = false;
      if (closed || !current()) return;
      if (result === "unavailable") {
        const delay = LOOK_RETRY_DELAYS_MS[Math.min(failures, LOOK_RETRY_DELAYS_MS.length - 1)];
        failures += 1;
        retry = setTimeout(() => void run(), delay);
      } else {
        failures = 0;
      }
      if (again) {
        again = false;
        void run();
      }
    };

    // A new choice made on this device is sent as soon as it is saved.
    let lastPending = useBotLookStore.getState().pendingByHost[serverId];
    const unsubscribe = useBotLookStore.subscribe((state) => {
      const next = state.pendingByHost[serverId];
      if (next !== undefined && next !== lastPending) {
        lastPending = next;
        void run();
      } else {
        lastPending = next;
      }
    });
    void run();
    if (active) poll = setInterval(() => void run(), LOOK_POLL_MS);
    return () => {
      closed = true;
      clearTimeout(retry);
      if (poll) clearInterval(poll);
      unsubscribe();
    };
  }, [active, client, epoch, linkable, serverId]);
  return null;
}

/**
 * Keeps every connected computer's look in step. The computer whose look the surface shows is
 * re-read on an interval; the others load when they connect. Nothing here is on the path to the
 * first frame: the device cache draws immediately, and a missing host or feature shows no error.
 */
export function BotLookStoreWatch({ host, active }: { host: string | null; active: boolean }) {
  const hosts = useHosts();
  return (
    <>
      {hosts.map((entry) => (
        <HostLookLink
          key={entry.serverId}
          serverId={entry.serverId}
          active={active && entry.serverId === host}
        />
      ))}
    </>
  );
}

/**
 * The provider the Bots root mounts: the active computer's look as `BotLookProvider`'s value, plus
 * the watch that syncs it. An unknown saved id is passed through and drawn as the default. When no
 * Bot or Space names a computer, the last computer shown keeps its look, so the roster does not
 * flicker; with none, the device choice is used. Per-Bot look (`Dot.mascot`) is not involved.
 */
export function HostBotLookProvider({
  host,
  active = true,
  children,
}: {
  host: string | null;
  active?: boolean;
  children: ReactNode;
}) {
  const [hydrated, setHydrated] = useState(() => useBotLookStore.persist.hasHydrated());
  useEffect(() => {
    const stop = useBotLookStore.persist.onFinishHydration(() => setHydrated(true));
    setHydrated(useBotLookStore.persist.hasHydrated());
    return stop;
  }, []);
  const hosts = useHosts();
  const remembered = useBotLookStore((state) => state.lastHost);
  // The overview has no Bot or Space to name a computer. Keep the last one it showed while that
  // computer is still saved, otherwise show the first saved computer, so a real look wins over an
  // old device value. Nothing here grants this device a new computer.
  const kept =
    remembered && hosts.some((entry) => entry.serverId === remembered) ? remembered : null;
  const effective = host ?? kept ?? hosts[0]?.serverId ?? null;
  const raw = useRawBotLook(effective);
  useEffect(() => {
    if (host) useBotLookStore.getState().setLastHost(host);
  }, [host]);
  return (
    <>
      {hydrated ? <BotLookStoreWatch host={effective} active={active} /> : null}
      <BotLookProvider value={raw}>{children}</BotLookProvider>
    </>
  );
}
