/**
 * The owner's requests: share this computer with a team and choose what each person gets. Only
 * the computer owner's own connection reaches these; a teammate has no daemon session at all.
 */
import type {
  TeamMemberAccessCommand,
  TeamMemberAccessState,
} from "@getpaseo/protocol/team-member";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { noTeamSwitches } from "./grant.js";
import type { TeamAccessStore } from "./store.js";

export function createTeamMemberOwner(input: {
  store: TeamAccessStore;
  /** Whether the account service has Team switched on. */
  enabled: () => Promise<boolean>;
  /** Null when this computer has no LAN or relay route a teammate could use. */
  computerLink: () => string | null;
}) {
  const { store } = input;

  async function state(): Promise<TeamMemberAccessState> {
    return {
      orgId: store.linkedOrg(),
      people: store.grants().map(({ accountId, memberRef, label, revision, switches }) => ({
        accountId,
        memberRef,
        label,
        revision,
        chats: switches.chats,
      })),
      activity: store.activity(100),
      computerLink: store.linkedOrg() && (await input.enabled()) ? input.computerLink() : null,
    };
  }

  async function run(command: TeamMemberAccessCommand): Promise<TeamMemberAccessState> {
    // Removing access always works; giving it needs Team switched on.
    if ((command.kind === "link" || command.kind === "set") && !(await input.enabled()))
      throw new Error("TEAM_ACCESS_OFF");
    switch (command.kind) {
      case "get":
        break;
      case "link":
        // An app that does not say who is sharing cannot be checked later, so it cannot share.
        if (!command.ownerId) throw new Error("TEAM_ACCESS_DENIED");
        store.link(command.orgId, command.ownerId);
        break;
      case "unlink":
        store.unlink();
        break;
      case "set": {
        if (!command.memberRef) throw new Error("TEAM_ACCESS_STALE");
        // Only switches this build enforces can be turned on from here.
        const saved = store.setGrant({
          accountId: command.accountId,
          memberRef: command.memberRef,
          label: command.label,
          revision: command.revision,
          switches: { ...noTeamSwitches(), chats: command.chats },
        });
        if (!saved) throw new Error("TEAM_ACCESS_STALE");
        break;
      }
      case "revoke":
        store.revoke(command.accountId);
        break;
    }
    return state();
  }

  /** This computer signed out, or signed in as someone other than the person who shared it. */
  function accountChanged(accountId: string | null): void {
    if (accountId === null || (store.linkedOwner() ?? accountId) !== accountId) store.unlink();
  }

  return { run, accountChanged };
}
export type TeamMemberOwner = ReturnType<typeof createTeamMemberOwner>;

type Request = Extract<SessionInboundMessage, { type: "team.member_access.request" }>;

export function createTeamMemberSessionHandler(input: {
  owner: TeamMemberOwner | undefined;
  /** True only for the owner's own client connection. */
  isOwner: () => boolean;
  emit: (message: SessionOutboundMessage) => void;
}) {
  return async function handle(message: Request): Promise<void> {
    const { requestId } = message;
    let state: TeamMemberAccessState | null = null;
    let error: string | null = null;
    try {
      if (!input.isOwner()) throw new Error("TEAM_ACCESS_DENIED");
      if (!input.owner) throw new Error("TEAM_ACCESS_UNAVAILABLE");
      state = await input.owner.run(message.command);
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : "";
      error = /^TEAM_ACCESS_[A-Z_]+$/.test(code) ? code : "TEAM_ACCESS_UNAVAILABLE";
    }
    input.emit({ type: "team.member_access.response", payload: { requestId, state, error } });
  };
}
