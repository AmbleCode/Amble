/**
 * A teammate's whole connection (ADR-0420). It arrives on the existing encrypted LAN or relay
 * door and never becomes a daemon session. It proves who the person is, lists the chats they
 * were given and hands out shared-chat invitations that work only while this connection does.
 */
import {
  TeamMemberGuestFrameSchema,
  type TeamMemberChat,
  type TeamMemberGuestFrame,
  type TeamMemberHostFrame,
  type TeamProofContext,
} from "@getpaseo/protocol/team-member";
import type { TeamAdmission, TeamMemberSession } from "./admission.js";

export interface TeamDoorSocket {
  send(data: string): unknown;
  close(code?: number, reason?: string): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
}

export interface TeamChatCandidate {
  chatId: string;
  title: string;
  projectId: string | null;
  projectName: string;
}

export interface TeamDoorPorts {
  /** Chats that could be shared at all: never a Bot's, a service's or another computer's. */
  chats(): Promise<TeamChatCandidate[]>;
  openChat(
    chatId: string,
    choice: { mode: "view" | "send"; name: string; alive: () => boolean; limitKey: string },
  ): Promise<{ shareId: string; invitation: string }>;
  closeChat(shareId: string): Promise<void>;
}

const FRAME_BYTES = 2048;
const HELLO_MS = 15_000;
/** Admitted teammates and not-yet-admitted peers are counted apart. */
const MAX_ADMITTED = 32;
/** One person's devices and windows. A further one displaces their oldest. */
const MAX_PER_ACCOUNT = 3;
const MAX_UNADMITTED = 16;
const MAX_OPENS_PER_MINUTE = 20;
const MAX_QUEUED = 8;
const MAX_OPEN_CHATS = 16;
const CLOSE_CODE = 4003;
const DENIED = "TEAM_ACCESS_DENIED";

export function createTeamMemberDoor(input: { admission: TeamAdmission; ports: TeamDoorPorts }) {
  const { admission, ports } = input;
  let admittedCount = 0;
  /** Oldest first. A newcomer displaces the oldest, so idle peers cannot hold the door shut. */
  const unadmitted = new Set<() => void>();
  /** Per account, oldest connection first; and the chats opened in the last minute. */
  const connections = new Map<string, Set<() => void>>();
  const opened = new Map<string, number[]>();

  /** Counted per person, so reconnecting does not start again from zero. */
  function mayOpen(accountId: string): boolean {
    const minuteAgo = Date.now() - 60_000;
    const recent = (opened.get(accountId) ?? []).filter((at) => at > minuteAgo);
    const allowed = recent.length < MAX_OPENS_PER_MINUTE;
    opened.set(accountId, allowed ? [...recent, Date.now()] : recent);
    return allowed;
  }

  function attach(socket: TeamDoorSocket, initial: unknown): void {
    if (unadmitted.size >= MAX_UNADMITTED) unadmitted.values().next().value?.();
    const lifetime = new AbortController();
    const shares = new Map<string, string>();
    let session: TeamMemberSession | undefined;
    let challenge: TeamProofContext | undefined;
    let greeted = false;
    let queued = 0;
    let queue: Promise<void> = Promise.resolve();
    const timer = setTimeout(() => finish(), HELLO_MS);
    timer.unref?.();

    const send = (frame: TeamMemberHostFrame) => {
      if (lifetime.signal.aborted) return;
      try {
        void Promise.resolve(socket.send(JSON.stringify(frame))).catch(() => finish());
      } catch {
        finish();
      }
    };

    function release() {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      if (session) {
        admittedCount -= 1;
        const mine = connections.get(session.accountId);
        mine?.delete(displace);
        if (mine?.size === 0) connections.delete(session.accountId);
      }
      unadmitted.delete(evict);
      if (challenge) admission.discard(challenge);
      clearTimeout(timer);
      session?.close();
      for (const shareId of shares.values()) void ports.closeChat(shareId).catch(() => {});
      shares.clear();
    }
    function finish(code = DENIED) {
      if (lifetime.signal.aborted) return;
      send({ type: "amble.team-member.closed", code });
      release();
      socket.close(CLOSE_CODE, code);
    }
    const evict = () => finish("TEAM_ACCESS_BUSY");
    const displace = () => finish("TEAM_ACCESS_BUSY");
    unadmitted.add(evict);

    /** One challenge per connection; asking again replaces it. */
    function ask() {
      if (challenge) admission.discard(challenge);
      challenge = admission.challenge();
      send({ type: "amble.team-member.challenge", context: challenge });
    }

    /** Only what this person may read now. */
    async function visible(member: TeamMemberSession): Promise<TeamMemberChat[]> {
      const level = member.grant()?.switches.chats.level;
      if (!level || level === "off") return [];
      const chats: TeamMemberChat[] = [];
      for (const chat of await ports.chats()) {
        const grant = member.grant();
        if (!grant) return [];
        const { projectIds, chatIds } = grant.switches.chats;
        const listed =
          chatIds.includes(chat.chatId) ||
          (chat.projectId !== null && projectIds.includes(chat.projectId));
        if (listed)
          chats.push({
            chatId: chat.chatId,
            title: chat.title,
            projectName: chat.projectName,
            level,
          });
      }
      return chats;
    }

    async function prove(
      frame: Extract<TeamMemberGuestFrame, { type: "amble.team-member.prove" }>,
    ) {
      if (session) {
        if (!(await session.renew(frame.context, frame.proof))) finish();
        return;
      }
      const admitted = await admission.admit(frame.context, frame.proof, lifetime.signal);
      if (lifetime.signal.aborted) return admitted.close();
      const mine = connections.get(admitted.accountId) ?? new Set<() => void>();
      if (mine.size >= MAX_PER_ACCOUNT) mine.values().next().value?.();
      if (admittedCount >= MAX_ADMITTED) {
        admitted.close();
        return finish("TEAM_ACCESS_BUSY");
      }
      admittedCount += 1;
      unadmitted.delete(evict);
      session = admitted;
      mine.add(displace);
      connections.set(admitted.accountId, mine);
      clearTimeout(timer);
      admitted.signal.addEventListener("abort", () => finish("TEAM_ACCESS_ENDED"), { once: true });
      send({ type: "amble.team-member.ready", chats: await visible(admitted) });
    }

    async function open(member: TeamMemberSession, chatId: string) {
      const refuse = () => send({ type: "amble.team-member.refused", chatId, code: DENIED });
      if (!mayOpen(member.accountId)) return finish("TEAM_ACCESS_BUSY");
      const chat = (await ports.chats()).find((candidate) => candidate.chatId === chatId);
      if (!chat) return refuse();
      const operation = { kind: "chat", chatId, projectId: chat.projectId } as const;
      if (!member.allows({ ...operation, action: "read" })) return refuse();
      const level = member.grant()?.switches.chats.level;
      const previous = shares.get(chatId);
      if (previous) await ports.closeChat(previous);
      shares.delete(chatId);
      if (shares.size >= MAX_OPEN_CHATS) return refuse();
      const name = member.grant()?.label;
      if (!name) return refuse();
      try {
        const share = await ports.openChat(chatId, {
          mode: level === "send" ? "send" : "view",
          name,
          alive: () => member.grant() !== null,
          limitKey: member.accountId,
        });
        // Access may have ended while the share was being made.
        if (lifetime.signal.aborted || !member.grant()) return void ports.closeChat(share.shareId);
        shares.set(chatId, share.shareId);
        send({ type: "amble.team-member.opened", chatId, invitation: share.invitation });
      } catch {
        refuse();
      }
    }

    async function serve(frame: TeamMemberGuestFrame) {
      if (frame.type === "amble.team-member.hello") {
        if (greeted) return finish();
        greeted = true;
        ask();
        return;
      }
      if (!greeted) return finish();
      if (frame.type === "amble.team-member.prove") return prove(frame);
      if (!session) return finish();
      if (frame.type === "amble.team-member.renew") return ask();
      await open(session, frame.chatId);
    }

    function receive(raw: unknown): void {
      if (lifetime.signal.aborted) return;
      let frame: TeamMemberGuestFrame;
      try {
        if (typeof raw !== "string" || Buffer.byteLength(raw) > FRAME_BYTES) return finish();
        frame = TeamMemberGuestFrameSchema.parse(JSON.parse(raw));
      } catch {
        return finish();
      }
      if (++queued > MAX_QUEUED) return finish("TEAM_ACCESS_BUSY");
      queue = queue
        .then(() => (lifetime.signal.aborted ? undefined : serve(frame)))
        .catch(() => finish())
        .finally(() => (queued -= 1));
    }

    socket.on("close", () => release());
    socket.on("error", () => finish());
    socket.on("message", receive);
    receive(initial);
  }

  return { attach };
}
export type TeamMemberDoor = ReturnType<typeof createTeamMemberDoor>;
