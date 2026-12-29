import type { TeamChatLevel } from "@getpaseo/protocol/team-member";

/** What a teammate is called for what they can do. Viewer reads; Collaborator also sends. */
export const ACCESS_LABELS: Record<TeamChatLevel, string> = {
  off: "No chats",
  read: "Viewer",
  send: "Collaborator",
};

export const ACCESS_OPTIONS: { value: TeamChatLevel; label: string }[] = [
  { value: "off", label: ACCESS_LABELS.off },
  { value: "read", label: "Viewer: read chats" },
  { value: "send", label: "Collaborator: read and send" },
];

export const SEND_WARNING =
  "Someone who can send messages can have the agent run anything on this computer as you, including whatever your AI provider is connected to. It is trust, not a sandbox: only give it to someone you would let use this computer.";

export const READ_NOTE =
  "They see the whole chat, including anything the agent has already shown in it.";
