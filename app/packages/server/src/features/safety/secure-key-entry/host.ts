// How the feature meets the host: the service for one agent manager, and the session's facts
// about whether a connection may enter keys.
import { DaemonStateGuard } from "../../../server/daemon-state-guard.js";
import {
  folderRequestAllowed,
  type SessionAuthorization,
} from "../../../server/authorization/index.js";
import { SecureKeyEntry, type SecureKeyPromptManager } from "./service.js";

const services = new WeakMap<object, SecureKeyEntry>();

export function createSecureKeyEntry(input: {
  manager: SecureKeyPromptManager;
  paseoHome: string;
  worktreesRoot?: string | undefined;
}): SecureKeyEntry {
  const guard = new DaemonStateGuard({
    paseoHome: input.paseoHome,
    worktreesRoot: input.worktreesRoot,
  });
  const service = new SecureKeyEntry({
    manager: input.manager,
    isProtected: (absolute) => guard.reachesDaemonState({ cwd: absolute }),
  });
  services.set(input.manager, service);
  return service;
}

export interface KeyEntryConnection {
  authorization: Pick<SessionAuthorization, "allowsInbound" | "deviceToggles">;
  /** Plugin connections and preview-only desktop viewers are never a person at a keyboard. */
  isPerson: boolean;
  /** Folders a limited device may name: the registered projects. */
  roots: () => Promise<readonly string[]>;
}

/**
 * Entering a key writes a file, so it takes what writing a file takes: file write access or a
 * terminal. Being allowed to answer chats is not enough (a "send messages" device can do that).
 */
export function mayEnterKeys(
  connection: KeyEntryConnection,
): (cwd: string, file: string) => Promise<boolean> {
  return async (cwd, file) => {
    const { authorization } = connection;
    if (!connection.isPerson) return false;
    if (authorization.allowsInbound({ type: "terminal_input" })) return true;
    if (!authorization.allowsInbound({ type: "fs.file.write.request" })) return false;
    if (!authorization.deviceToggles()) return true;
    return folderRequestAllowed(
      { type: "fs.file.write.request", cwd, path: file } as Parameters<
        typeof folderRequestAllowed
      >[0],
      connection.roots,
    );
  };
}

/** Whether a chat's latest message from a person came from a device limited like this. */
export function startedByLimitedDevice(manager: object, agentId: string): boolean {
  return services.get(manager)?.startedByLimitedDevice(agentId) === true;
}

/** Records who last messaged a chat, so an agent can't raise the card for a limited device. */
export function noteMessageSender(
  manager: object,
  agentId: string,
  sender: Pick<KeyEntryConnection, "authorization"> & { fromAgent: boolean },
): void {
  const { authorization } = sender;
  const mayEnter =
    authorization.allowsInbound({ type: "terminal_input" }) ||
    authorization.allowsInbound({ type: "fs.file.write.request" });
  // Another agent's message never lifts the block; a sender that can't enter keys always sets it,
  // whatever it says about where the message came from.
  if (mayEnter && sender.fromAgent) return;
  services.get(manager)?.noteSender(agentId, mayEnter);
}
