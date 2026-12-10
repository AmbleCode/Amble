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
import type { GuestChannel, GuestPorts } from "@/features/conversations/workspace-share";

/** Well inside the computer's two-minute lease. */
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

async function connect(input: TeamSessionInput): Promise<GuestChannel> {
  for (const route of [input.link.lan, input.link.relay]) {
    if (!route) continue;
    try {
      return await input.ports.open(route);
    } catch {
      // Try the next route.
    }
  }
  throw new Error("TEAM_COMPUTER_UNREACHABLE");
}

export async function openTeamSession(input: TeamSessionInput): Promise<TeamSession> {
  const channel = await connect(input);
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
      // The proof is for the computer this link names, and for no other.
      const named = input.link.relay ?? input.link.lan;
      if (context.hostId !== named?.serverId) throw new Error();
      if (context.daemonPublicKeyB64 !== named.daemonPublicKeyB64) throw new Error();
      const proof = await input.prove(context);
      if (!done) say({ type: "amble.team-member.prove", context, proof });
    } catch {
      finish(true);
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
