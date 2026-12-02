import { sendArtifactsAction, type ArtifactsPorts } from "@/features/agent-session/artifacts";
import { publishedLibraryArtifact, type PublishedLibraryArtifact } from "./model";

export interface PublishedHost {
  serverId: string;
  serverName: string;
  connected: boolean;
  denied: boolean;
  /** The computer advertises `features.artifacts` to this connection. */
  supported: boolean;
  /** Changes whenever the connection is replaced, so the store is read again. */
  connection: number;
  ports: ArtifactsPorts;
}

export interface PublishedHostState {
  serverId: string;
  serverName: string;
  status: "loading" | "ready" | "error";
  /** The computer's own reason, when it sent one. */
  message?: string;
}

export interface PublishedSnapshot {
  entries: PublishedLibraryArtifact[];
  hosts: PublishedHostState[];
}

export const EMPTY_PUBLISHED_SNAPSHOT: PublishedSnapshot = { entries: [], hosts: [] };

interface Saved {
  host: PublishedHost;
  entries: PublishedLibraryArtifact[];
  state: PublishedHostState;
  /** The connection whose read is held or in flight; null when a new read is needed. */
  read: number | null;
  attempt: number;
}

/**
 * Published artifacts from each computer's own store. Every computer loads, fails and is
 * withdrawn on its own, so one old, offline or damaged store never blanks the others.
 * Holds listing metadata for this page visit only; content is read when an item opens.
 */
export function createPublishedCatalog() {
  const computers = new Map<string, Saved>();
  const listeners = new Set<() => void>();
  let snapshot = EMPTY_PUBLISHED_SNAPSHOT;

  function emit() {
    const saved = [...computers.values()];
    snapshot = {
      entries: saved.flatMap((computer) => computer.entries),
      // An offline computer that was never read has nothing to report.
      hosts: saved
        .filter((computer) => computer.read !== null || computer.entries.length > 0)
        .map((computer) => computer.state),
    };
    listeners.forEach((listener) => listener());
  }

  function state(
    host: PublishedHost,
    status: PublishedHostState["status"],
    message?: string,
  ): PublishedHostState {
    return {
      serverId: host.serverId,
      serverName: host.serverName,
      status,
      ...(message ? { message } : {}),
    };
  }

  async function read(computer: Saved): Promise<void> {
    const { host } = computer;
    const attempt = ++computer.attempt;
    computer.read = host.connection;
    computer.state = state(host, "loading");
    emit();
    const result = await sendArtifactsAction(host.ports, { op: "list", includeArchived: true });
    if (computers.get(host.serverId) !== computer || computer.attempt !== attempt) return;
    if (result?.kind === "list") {
      computer.entries = result.artifacts.map((artifact) =>
        publishedLibraryArtifact(computer.host, artifact),
      );
      computer.state = state(computer.host, "ready");
    } else {
      // A refusal, a damaged store or no answer: nothing here can be vouched for or opened.
      computer.entries = [];
      computer.state = state(
        computer.host,
        "error",
        result?.kind === "error" ? result.message : undefined,
      );
    }
    emit();
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    updateHosts(hosts: readonly PublishedHost[]) {
      const present = new Set(hosts.map((host) => host.serverId));
      for (const serverId of computers.keys())
        if (!present.has(serverId)) computers.delete(serverId);
      const pending: Saved[] = [];
      for (const host of hosts) {
        // Access ended, or this connection no longer has a store to read.
        if (host.denied || (host.connected && !host.supported)) {
          computers.delete(host.serverId);
          continue;
        }
        let computer = computers.get(host.serverId);
        if (!computer) {
          if (!host.connected) continue;
          computer = { host, entries: [], state: state(host, "loading"), read: null, attempt: 0 };
          computers.set(host.serverId, computer);
        }
        computer.host = host;
        computer.state = { ...computer.state, serverName: host.serverName };
        if (!host.connected) {
          // Keep what was listed; forget any read in flight and ask again on reconnection.
          computer.attempt++;
          computer.read = null;
          computer.state = state(host, "ready");
          if (computer.entries.length === 0) computers.delete(host.serverId);
        } else if (computer.read !== host.connection) pending.push(computer);
      }
      emit();
      for (const computer of pending) void read(computer);
    },
    /** Read again: one computer, or every connected one. */
    async refresh(serverId?: string): Promise<void> {
      await Promise.all(
        [...computers.values()]
          .filter((computer) => computer.host.connected)
          .filter((computer) => !serverId || computer.host.serverId === serverId)
          .map(read),
      );
    },
    /** Late replies are ignored afterwards. A later `updateHosts` starts over. */
    dispose() {
      computers.clear();
      snapshot = EMPTY_PUBLISHED_SNAPSHOT;
    },
  };
}

export type PublishedCatalog = ReturnType<typeof createPublishedCatalog>;
