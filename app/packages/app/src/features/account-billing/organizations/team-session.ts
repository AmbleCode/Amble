// A teammate's connection to a shared computer. It speaks only the team messages: no daemon
// session, no pairing, and no account token is sent to the computer.
import {
  TeamMemberHostFrameSchema,
  type TeamComputerLink,
  type TeamMemberChat,
  type TeamMemberGuestFrame,
  type TeamMemberHostFrame,
  type TeamProofContext,
} from "@getpaseo/protocol/team-member";
import type { GuestPorts } from "@/features/conversations/workspace-share";

/** Well inside the computer's five-minute lease. */
export const TEAM_RENEW_MS = 40_000;
const TIMEOUT_MS = 30_000;

export interface TeamSession {
  chats: TeamMemberChat[];
  /** A shared-chat invitation that works only while this session is open. */
  open(chatId: string): Promise<string>;
  close(): void;
}

export interface TeamSessionInput {
  ports: GuestPorts;
  link: TeamComputerLink;
  /** Registers a proof with the account service and returns the receipt. */
  prove(context: TeamProofContext): Promise<string>;
  ended(): void;
  renewMs?: number;
  timeoutMs?: number;
}

/** The channel and the computer it is pinned to; a proof is made for that computer only. */
async function connect(input: TeamSessionInput) {
  for (const route of [input.link.lan, input.link.relay]) {
    if (!route) continue;
    try {
      return { channel: await input.ports.open(route), route };
    } catch {
      // Try the next route.
    }
  }
  throw new Error("TEAM_COMPUTER_UNREACHABLE");
}

export async function openTeamSession(input: TeamSessionInput): Promise<TeamSession> {
  const { channel, route } = await connect(input);
  let done = false;
  let renewal: ReturnType<typeof setInterval> | undefined;
  let opening: { chatId: string; settle(invitation: string | null): void } | undefined;
  let ready: ((chats: TeamMemberChat[] | null) => void) | undefined;

  const finish = (notify: boolean) => {
    if (done) return;
    done = true;
    clearInterval(renewal);
    const wasOpening = ready;
    ready?.(null);
    opening?.settle(null);
    channel.close();
    if (notify && !wasOpening) input.ended();
  };
  const say = (frame: TeamMemberGuestFrame) =>
    void channel.send(JSON.stringify(frame)).catch(() => finish(true));

  async function answer(context: TeamProofContext) {
    try {
      // The proof is for the computer this channel is pinned to, and for no other.
      if (
        context.hostId !== route.serverId ||
        context.daemonPublicKeyB64 !== route.daemonPublicKeyB64
      )
        throw new Error("TEAM_ACCESS_DENIED");
      const proof = await input.prove(context);
      if (!done) say({ type: "amble.team-member.prove", context, proof });
    } catch (error) {
      // A renewal that cannot reach the account service is tried again; the computer ends the
      // connection if none gets through before its lease runs out.
      const message = error instanceof Error ? error.message : "";
      const refused = /TEAM_ACCESS_DENIED|ACCOUNT_AUTH_REQUIRED/.test(message);
      if (ready || refused) finish(true);
    }
  }

  function receive(frame: TeamMemberHostFrame) {
    switch (frame.type) {
      case "amble.team-member.challenge":
        void answer(frame.context);
        return;
      case "amble.team-member.ready":
        ready?.(frame.chats);
        return;
      case "amble.team-member.opened":
        if (opening?.chatId === frame.chatId) opening.settle(frame.invitation);
        return;
      case "amble.team-member.refused":
        if (opening?.chatId === frame.chatId) opening.settle(null);
        return;
      case "amble.team-member.closed":
        finish(true);
    }
  }

  channel.message((data) => {
    if (done) return;
    try {
      if (typeof data !== "string") throw new Error();
      receive(TeamMemberHostFrameSchema.parse(JSON.parse(data)));
    } catch {
      // Includes an older computer, which answers with its ordinary refusal.
      finish(true);
    }
  });
  channel.closed(() => finish(true));

  const chats = await new Promise<TeamMemberChat[]>((resolve, reject) => {
    const timer = setTimeout(() => finish(false), input.timeoutMs ?? TIMEOUT_MS);
    ready = (listed) => {
      clearTimeout(timer);
      ready = undefined;
      if (listed) resolve(listed);
      else reject(new Error("TEAM_ACCESS_DENIED"));
    };
    say({ type: "amble.team-member.hello", v: 1 });
  });
  renewal = setInterval(
    () => say({ type: "amble.team-member.renew" }),
    input.renewMs ?? TEAM_RENEW_MS,
  );

  return {
    chats,
    open(chatId) {
      if (done || opening) return Promise.reject(new Error("TEAM_ACCESS_DENIED"));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => opening?.settle(null), input.timeoutMs ?? TIMEOUT_MS);
        opening = {
          chatId,
          settle(invitation) {
            clearTimeout(timer);
            opening = undefined;
            if (invitation) resolve(invitation);
            else reject(new Error("TEAM_ACCESS_DENIED"));
          },
        };
        say({ type: "amble.team-member.open", chatId });
      });
    },
    close: () => finish(false),
  };
}
