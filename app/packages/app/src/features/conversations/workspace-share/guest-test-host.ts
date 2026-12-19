// A stand-in computer for the guest tests: it checks every message it is sent.
import {
  WorkspaceShareGuestFrameSchema,
  WorkspaceShareHostFrameSchema,
  type WorkspaceShareGuestFrame,
} from "@getpaseo/protocol/workspace-share";
import { vi } from "vitest";
import type { GuestChannel, GuestPorts } from "./guest-client";
import { createSavedChats } from "./saved-chats";

export const relay = {
  serverId: "host-1",
  daemonPublicKeyB64: "a".repeat(43) + "=",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
export const secret = "s".repeat(43);

interface Connection {
  sent: WorkspaceShareGuestFrame[];
  push(frame: unknown): void;
  drop(): void;
}

/** What the stand-in refuses: the whole connection, or one message. */
interface Answers {
  /** When the welcome says the share ends; a minute from now by default. */
  expiresAt?: number;
  /** What the welcome says about the link; older computers say nothing. */
  mode?: "view" | "send";
  /** The computer's display name; null stands for an older computer that names none. */
  computerName?: string | null;
  refuse?: () => string | undefined;
  reject?: () => string | undefined;
}

export function stand(answers: Answers = {}) {
  const connections: Connection[] = [];
  const open = async (): Promise<GuestChannel> => {
    let toGuest: (data: string) => void = () => {};
    let onClose = () => {};
    const push = (frame: unknown) => queueMicrotask(() => toGuest(JSON.stringify(frame)));
    const connection: Connection = { sent: [], push, drop: () => onClose() };
    connections.push(connection);
    return {
      message(listener) {
        toGuest = listener;
        return () => {};
      },
      closed(listener) {
        onClose = listener;
        return () => {};
      },
      close: vi.fn(),
      async send(data) {
        const frame = WorkspaceShareGuestFrameSchema.parse(JSON.parse(data));
        connection.sent.push(frame);
        if (frame.type === "amble.workspace-share.hello") {
          const refused = answers.refuse?.();
          if (refused) {
            push({ type: "amble.workspace-share.closed", code: refused });
            return;
          }
          const computerName =
            answers.computerName === null ? undefined : (answers.computerName ?? "Studio Mac");
          const welcome = WorkspaceShareHostFrameSchema.parse({
            type: "amble.workspace-share.welcome",
            workspaceLabel: "My app",
            title: "Login fix",
            ...(computerName ? { computerName } : {}),
            status: "idle",
            expiresAt: answers.expiresAt ?? Date.now() + 60_000,
            guestName: frame.name ?? "Guest 1",
            ...(answers.mode ? { mode: answers.mode } : {}),
          });
          push(welcome);
          push({
            type: "amble.workspace-share.snapshot",
            items: [{ type: "assistant_message", text: "Hel" }],
          });
        }
        if (frame.type === "amble.workspace-share.prompt") {
          const rejected = answers.reject?.();
          push(
            rejected
              ? { type: "amble.workspace-share.prompt_rejected", code: rejected }
              : { type: "amble.workspace-share.prompt_accepted" },
          );
        }
      },
    };
  };
  const ports: GuestPorts = { open };
  const last = () => connections.at(-1)!;
  return { ports, connections, last };
}

export function memory() {
  let value: string | null = null;
  return createSavedChats({
    read: async () => value,
    write: async (next) => {
      value = next;
    },
  });
}
