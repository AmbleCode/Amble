import type { SupportedLocale } from "../locales";
import { ar, ja, ko, zhCN } from "./shared-chat-translations-asia";
import { es, fr, ptBR, ru, uk } from "./shared-chat-translations-europe";

// Sharing one chat through a link (ADR-0357, ADR-0385). The translations have not been reviewed
// by native speakers.
const en = {
  menu: "Share this chat",
  title: "Share this chat",
  can: "Anyone with the link can join in the Amble app, read this chat's whole history and send messages to this agent. The history includes thinking, commands, their output and file contents.",
  cannot:
    "In the app they can't answer permission requests, change the model, mode or settings, or open other chats. Through the agent they may reach whatever its tools allow.",
  warningTitle: "Check before you share",
  warning:
    "Anyone who gets this link can read this chat's history, including files and command output, which may contain secrets. They can make the agent run commands and read or change files on this computer until the link expires or you stop sharing. Depending on the agent and its mode, it may do this without asking you.",
  currentMode: "This chat's permission mode is now {{mode}}.",
  warningAfter:
    "Stopping sharing ends the current reply. It doesn't undo changes, or stop background programs, schedules or other agents already started.",
  approvals:
    "When the agent does ask, only a person using your Amble app can allow it. An agent that can run commands on this computer could get around that.",
  confirmTitle: "Create a link for this chat?",
  confirm: "I understand, create link",
  timing:
    "Up to 8 people can be connected at once. The link ends after 7 days unless you renew it. Closing or archiving this chat ends sharing.",
  create: "Create link",
  creating: "Creating...",
  link: "Link",
  linkHint:
    "Send it privately. It is shown once. To join, paste it into Amble under Add computer, Join a shared chat.",
  copy: "Copy link",
  copied: "Link copied",
  lanOnly:
    "People must be on your local network. Turn on remote access for them to connect from elsewhere.",
  nobody: "Nobody is connected. The link ends {{time}}.",
  here: "Connected: {{names}}. The link ends {{time}}.",
  renew: "Renew for 7 days",
  stop: "Stop sharing",
  done: "Done",
  ended: "Sharing ended.",
  bannerLink: "Anyone with the link can join this chat until {{time}}.",
  bannerShared: "Shared with {{names}}. The link ends {{time}}.",
  bannerEnding: "The share link ends soon, {{time}}. Renew to keep it.",
  bannerExpired: "The share link expired.",
  bannerClosed: "Sharing ended because this chat was closed.",
  bannerAttempts: "Sharing ended after too many wrong attempts to join.",
  bannerEnded: "Sharing ended.",
  manage: "Manage",
  closeTitle: "End sharing?",
  closeMessage: "This chat is shared. Closing it ends sharing and disconnects anyone who joined.",
  archiveMessage:
    "This chat is shared. Archiving it ends sharing and disconnects anyone who joined.",
  workspaceMessage:
    "A chat here is shared. Archiving the workspace ends sharing and disconnects anyone who joined.",
  manyMessage:
    "{{count}} of these chats are shared. Continuing ends sharing and disconnects anyone who joined.",
  confirmEnd: "End sharing and continue",
  cancel: "Cancel",
  closeFailed:
    "Sharing could not be ended, so nothing was closed. Check this computer's connection. (WORKSPACE_SHARE_UNAVAILABLE)",
  reasonParent: "This chat reports to another agent, so it can't be shared.",
  reasonManaged: "Bot and Manager chats can't be shared.",
  reasonShared: "This chat is already shared.",
  reasonWorkspace: "The workspace isn't available.",
  reasonNoRoute: "Turn on local network or remote access on this computer first.",
  reasonPlan: "Sharing a chat needs a paid plan on this computer.",
  reasonLimit: "Too many chats are shared. Stop sharing one first.",
  failed: "Sharing could not be updated. ({{code}})",
  guestTitle: "Shared chat",
  joinOption: "Join a shared chat",
  joinOptionHint: "Paste a link to one chat on someone's computer.",
  joinIntro: "Paste the link you were sent.",
  joinPlaceholder: "Shared chat link",
  yourName: "Your name (optional)",
  join: "Join",
  joining: "Connecting...",
  openBefore: "This link was set to end {{time}}.",
  saved: "Your shared chats",
  sectionTitle: "Shared chats",
  empty: "No shared chats yet. Join one with a link.",
  open: "Open",
  remove: "Remove",
  back: "Back",
  statusIdle: "Ready",
  statusWorking: "Working...",
  statusWaiting: "Waiting for the owner to answer a request",
  statusError: "The agent hit an error",
  statusUnavailable: "Unavailable",
  statusOffline: "Not connected. Retrying...",
  you: "You",
  owner: "Owner",
  agent: "Agent",
  thinking: "Thinking",
  todo: "To-do",
  toolRunning: "Running",
  toolCompleted: "Finished",
  toolFailed: "Failed",
  toolCanceled: "Canceled",
  showDetails: "Show details",
  hideDetails: "Hide details",
  showAll: "Show all {{count}} lines",
  truncated: "Cut here. The rest isn't sent.",
  people: "Here now: {{names}}",
  appearAs: "You appear as {{name}}",
  changeName: "Change name",
  saveName: "Save name",
  messagePlaceholder: "Message the agent",
  send: "Send",
  guestEnding: "This link ends soon, {{time}}.",
  endedTitle: "This shared chat has ended",
  endedMessage: "The owner stopped sharing, or closed or archived the chat.",
  expiredTitle: "This link has expired",
  expiredMessage: "Ask the owner for a new link.",
  invalidInvitation:
    "This link doesn't work. It may be incomplete or no longer exist. (WORKSPACE_SHARE_INVITATION_INVALID)",
  guestsFull: "This link already has 8 people connected. (WORKSPACE_SHARE_GUESTS_FULL)",
  sendWaiting: "The agent is waiting for the owner to answer a request. Send again afterwards.",
  sendLimited: "Too many messages. Wait a minute.",
  unreachable:
    "Could not reach the other computer. Check that it is on and online. (WORKSPACE_SHARE_UNAVAILABLE)",
  guestFailed: "Something went wrong. ({{code}})",
  accessLabel: "Access",
  viewOnly: "View only",
  viewOnlyHint: "They can read this chat live. They can't send messages.",
  canSend: "Can send messages",
  canSendHint: "They can message the agent. They can't approve requests or change settings.",
  durationLabel: "Link lasts",
  durationHour: "1 hour",
  durationDay: "1 day",
  durationWeek: "7 days",
  detailsTitle: "What they can see and do",
  seesHistory:
    "Read this chat's whole history, live, including commands, their output and file contents. These can contain secrets.",
  canRunCommands:
    "Send messages that can make the agent run commands and read or change files on this computer.",
  onlyYouApprove: "Only you, in your own Amble app, can allow a request.",
  cannotDo:
    "They can't answer permission requests, change the model, mode or settings, or open other chats, files or terminals.",
  limitsLine: "Up to 8 people at once. Closing or archiving this chat ends sharing.",
  modeBadge: "Permission mode: {{mode}}. The agent may act without asking.",
  viewOnlyNotice: "View only. You can read this chat but not send messages.",
  renewLink: "Renew link",
  viewOnlyUnsupported:
    "This computer's Amble is too old to make view-only links. Update it first. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
  viewOnlyOlder:
    "This computer's Amble is too old to make view-only links, so links here can send messages. Update it to get view only.",
  modeTagView: "View only",
  modeTagSend: "Can send",
};

export type SharedChatCopy = typeof en;
export type SharedChatKey = keyof SharedChatCopy;

export const sharedChatResources: Record<SupportedLocale, SharedChatCopy> = {
  en,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
};
