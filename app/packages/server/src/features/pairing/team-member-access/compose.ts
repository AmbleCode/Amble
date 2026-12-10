/** Joins team access to this computer's chats and routes. The composition root calls it once. */
import { encodeTeamComputerLink, type TeamComputerLink } from "@getpaseo/protocol/team-member";
import { createTeamAdmission, type TeamProofVerifier } from "./admission.js";
import { createTeamMemberDoor, type TeamChatCandidate } from "./door.js";
import { createTeamMemberOwner } from "./owner.js";
import { TeamAccessStore } from "./store.js";
import type { PairingSnapshot } from "../client-identity/index.js";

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
      choice: { mode: "view" | "send"; name: string; alive?: () => boolean },
    ): Promise<{ shareId: string; invitation: string }>;
    closeMember(shareId: string): Promise<void>;
  };
  routes(): Pick<TeamComputerLink, "relay" | "lan">;
  computerName(): string;
}

export function composeTeamMemberAccess(input: {
  pairings: PairingSnapshot;
  hostId: string;
  daemonPublicKeyB64: string;
  /** Null when no account service is configured: teammates are then refused. */
  verify: TeamProofVerifier | null;
  ports: TeamAccessPorts;
}) {
  const { ports } = input;
  const store = new TeamAccessStore(input.pairings);
  const admission = createTeamAdmission({
    hostId: input.hostId,
    daemonPublicKeyB64: input.daemonPublicKeyB64,
    store,
    verify: input.verify ?? (() => Promise.reject(new Error("TEAM_ACCESS_UNAVAILABLE"))),
  });

  async function chats(): Promise<TeamChatCandidate[]> {
    const listed: TeamChatCandidate[] = [];
    for (const chat of await ports.chats()) {
      if (chat.internal || chat.archivedAt || !chat.workspaceId) continue;
      const project = await ports.workspaceProject(chat.workspaceId);
      if (!project || !(await ports.shares.shareable(chat.id))) continue;
      listed.push({ chatId: chat.id, title: chat.title?.trim() || "Chat", ...project });
    }
    return listed;
  }

  const door = createTeamMemberDoor({
    admission,
    ports: { chats, openChat: ports.shares.openMember, closeChat: ports.shares.closeMember },
  });
  const owner = createTeamMemberOwner({
    store,
    computerLink: () => {
      const routes = ports.routes();
      if (!routes.relay && !routes.lan) return null;
      return encodeTeamComputerLink({ label: ports.computerName().slice(0, 160), ...routes });
    },
  });

  return { door, owner, close: () => admission.close() };
}
