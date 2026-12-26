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
  "zh-CN": {
    title: "工作树",
    autoCleanup: {
      title: "自动删除旧工作树",
      hint: "创建新工作树时，Amble 会移除超出上限且可安全移除的最旧工作树。",
      confirmTitle: "自动删除旧工作树？",
      confirmMessage:
        "Amble 会自动删除超出上限的最旧工作树，不会再次询问。含有聊天、未提交或未推送的工作，或被忽略文件的工作树会被保留。",
      confirmAction: "开启",
    },
    keepCount: {
      title: "保留的工作树数量",
      hint: "与进行中的聊天关联的工作树也计入此上限，但 Amble 会保留它们。",
      invalid: "请输入 1 或更大的整数。",
      save: "保存",
    },
    saveFailed: "无法保存。请重试。",
    list: {
      title: "受管理的工作树",
      refresh: "刷新",
      refreshing: "正在刷新...",
      empty: "还没有工作树",
      loadFailed: "无法加载工作树。请重试。",
      noChat: "无聊天",
      chat: "聊天：{{title}}",
      lastUsed: "上次使用：{{time}}",
      lastUsedUnknown: "上次使用时间未知",
      size: "大小：{{size}}",
      liveChat: "正被进行中的聊天使用",
    },
    remove: {
      action: "移除",
      removing: "正在移除...",
      accessibilityLabel: "移除工作树 {{name}}",
      confirmTitle: "移除工作树？",
      confirmMessage: "Amble 将从这台电脑上删除工作树 {{name}}。",
      failed: "无法移除工作树。",
    },
  },
} as const;
