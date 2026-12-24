// Settings > Worktrees: keep-limit cleanup and the managed worktree list (ADR-0448). The other
// locales fall back to English until they are translated.
const en = {
  title: "Worktrees",
  autoCleanup: {
    title: "Automatically delete old worktrees",
    hint: "When a new worktree is made, Amble removes the oldest ones above the limit that are safe to remove.",
    confirmTitle: "Delete old worktrees automatically?",
    confirmMessage:
      "Amble will delete the oldest worktrees above your limit without asking again. It keeps any with a chat, uncommitted or unpushed work, or ignored files.",
    confirmAction: "Turn on",
  },
  keepCount: {
    title: "Worktrees to keep",
    hint: "Worktrees linked to a live chat count toward this limit, but Amble keeps them.",
    invalid: "Enter a whole number of 1 or more.",
    save: "Save",
  },
  saveFailed: "Could not save. Try again.",
  list: {
    title: "Managed worktrees",
    refresh: "Refresh",
    refreshing: "Refreshing...",
    empty: "No worktrees yet",
    loadFailed: "Could not load worktrees. Try again.",
    noChat: "No chat",
    chat: "Chat: {{title}}",
    lastUsed: "Last used {{time}}",
    lastUsedUnknown: "Last used unknown",
    size: "Size {{size}}",
    liveChat: "In use by a live chat",
  },
  remove: {
    action: "Remove",
    removing: "Removing...",
    accessibilityLabel: "Remove worktree {{name}}",
    confirmTitle: "Remove worktree?",
    confirmMessage: "Amble will delete the worktree {{name}} from this computer.",
    failed: "Could not remove the worktree.",
  },
} as const;

export const worktreeRetentionResources = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko: en,
  "pt-BR": en,
  ru: en,
  uk: en,
  "zh-CN": en,
} as const;
