import { useEffect, useRef, useSyncExternalStore } from "react";
import { isHostRuntimeConnected, useHostRuntimeSnapshot, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useHostPetsStore } from "./host-pets";
import type { PetLibraryClient } from "./host-pets-store";

function HostPetLibrary({ serverId }: { serverId: string }) {
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((value) => value.sessions[serverId]);
  const client = runtime?.client ?? null;
  const info = session?.client === client ? session?.serverInfo : null;
  // Owner authority and the host's own flag, as for Bots sync. A viewer never sees the library.
  const usable =
    !!client &&
    isHostRuntimeConnected(runtime) &&
    info?.permissions?.includes("daemon.manage") === true &&
    info.features?.botPetLibrary === true &&
    typeof client.botPets === "function";
  const epoch = runtime?.connectionEpoch;
  useEffect(() => {
    if (!usable || !client) return undefined;
    void useHostPetsStore.getState().attach(serverId, client as PetLibraryClient);
    // COMPAT(botPetsChanged, ADR-0189): a host that understands it says when its library changed
    // (an agent's add_pet, an import or removal from another device), and the list is read again.
    // An older host sends nothing, so its list is read on attach only, as before. refresh keeps the
    // last list on failure.
    const stop = client.on("bot.pets.changed", () => {
      void useHostPetsStore.getState().refresh(serverId);
    });
    return () => {
      stop();
      useHostPetsStore.getState().detach(serverId);
    };
  }, [usable, client, epoch, serverId]);
  return null;
}

const claims: symbol[] = [];
const listeners = new Set<() => void>();
function publish() {
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const read = (): symbol | null => claims[0] ?? null;

/**
 * Attaches every connected computer that keeps a pet library, so imported pets follow the person to
 * each device paired with that computer, and re-reads a library when its computer reports a change.
 * Renders nothing.
 */
export function PetLibraryHosts() {
  const hosts = useHosts();
  // Mounted by the Bots screen and by the watch link. Only the first runs the attach, so one
  // leaving never detaches a library the other still shows.
  const mine = useRef<symbol | null>(null);
  if (!mine.current) mine.current = Symbol("pet-library");
  const claim = mine.current;
  useEffect(() => {
    claims.push(claim);
    publish();
    return () => {
      claims.splice(claims.indexOf(claim), 1);
      publish();
    };
  }, [claim]);
  if (useSyncExternalStore(subscribe, read, read) !== claim) return null;
  return (
    <>
      {hosts.map((host) => (
        <HostPetLibrary key={host.serverId} serverId={host.serverId} />
      ))}
    </>
  );
}
