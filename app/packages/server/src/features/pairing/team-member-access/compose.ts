/** Joins team access to this computer's chats and routes. The composition root calls it once. */
import { encodeTeamComputerLink, type TeamComputerLink } from "@getpaseo/protocol/team-member";
import { createTeamAdmission, type TeamProofVerifier } from "./admission.js";
import { createTeamMemberDoor, type TeamChatCandidate } from "./door.js";
import { createTeamMemberOwner } from "./owner.js";
import { TeamAccessStore } from "./store.js";
import type { PairingSnapshot } from "../client-identity/index.js";
import { redactForArchive } from "../../safety/secret-redaction/index.js";

interface SavedChat {
  id: string;
  title?: string | null;
  workspaceId?: string;
  archivedAt?: string | null;
  internal?: boolean;
}

export interface TeamAccessPorts {
  chats(): Promise<SavedChat[]>;
  workspaceProject(workspaceId: string): Promise<{ projectId: string; projectName: string } | null>;
  shares: {
    shareable(chatId: string): Promise<boolean>;
    openMember(
      chatId: string,
      choice: { mode: "view" | "send"; name: string; alive?: () => boolean; limitKey?: string },
    ): Promise<{ shareId: string; invitation: string }>;
    closeMember(shareId: string): Promise<void>;
  };
  routes(): Pick<TeamComputerLink, "relay" | "lan">;
  computerName(): string;
}

/**
 * A proof counts only while the Team switch is on. The proof is checked first, so an account
 * service that cannot be reached still ends a session by the lease and not at once.
 */
function switchedProof(
  verify: TeamProofVerifier | null,
  enabled: () => Promise<boolean>,
): TeamProofVerifier {
  return async (context, proof, signal, ownerId) => {
    if (!verify) throw new Error("TEAM_ACCESS_UNAVAILABLE");
    const answer = await verify(context, proof, signal, ownerId);
    if (!(await enabled())) throw new Error("TEAM_ACCESS_DENIED");
    return answer;
  };
}

export function composeTeamMemberAccess(input: {
  pairings: PairingSnapshot;
  hostId: string;
  daemonPublicKeyB64: string;
  /** Null when no account service is configured: teammates are then refused. */
  verify: TeamProofVerifier | null;
  /** The account service's one Team switch. While it says no, nobody can be given anything. */
  enabled: () => Promise<boolean>;
  ports: TeamAccessPorts;
}) {
  const { ports } = input;
  const store = new TeamAccessStore(input.pairings);
  const admission = createTeamAdmission({
    hostId: input.hostId,
    daemonPublicKeyB64: input.daemonPublicKeyB64,
    store,
    verify: switchedProof(input.verify, input.enabled),
  });

  async function chats(): Promise<TeamChatCandidate[]> {
    const listed: TeamChatCandidate[] = [];
    for (const chat of await ports.chats()) {
      if (chat.internal || chat.archivedAt || !chat.workspaceId) continue;
      const project = await ports.workspaceProject(chat.workspaceId);
      if (!project || !(await ports.shares.shareable(chat.id))) continue;
      const title = redactForArchive(chat.title?.trim() || "Chat");
      listed.push({ chatId: chat.id, title, ...project });
    }
    return listed;
  }

  const door = createTeamMemberDoor({
    admission,
    ports: { chats, openChat: ports.shares.openMember, closeChat: ports.shares.closeMember },
  });
  const owner = createTeamMemberOwner({
    store,
    enabled: input.enabled,
    computerLink: () => {
      const routes = ports.routes();
      if (!routes.relay && !routes.lan) return null;
      return encodeTeamComputerLink({ label: ports.computerName().slice(0, 160), ...routes });
    },
  });

  return { door, owner, close: () => admission.close() };
}
