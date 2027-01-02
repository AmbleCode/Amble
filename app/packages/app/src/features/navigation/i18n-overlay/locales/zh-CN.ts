import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base zh-CN catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { zhCNPorted } from "@/i18n/resources/amble-ported";
import { zhCNNavPorted } from "@/i18n/resources/amble-nav-ported";
import { zhCNWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { zhCNRestored } from "@/i18n/resources/amble-restored-ported";
import { zhCNOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { zhCNRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { zhCNLocalePorted } from "@/i18n/resources/amble-locale-zh-CN";
import { zhCNRelease028Gaps } from "@/i18n/resources/zh-CN-release-028-gaps";
import { zhCN as ambleZhCN } from "@/i18n/resources/zh-CN";
import { zhCNTranslated } from "@/i18n/resources/zh-CN-translated";
import { shareInResources } from "@/i18n/resources/share-in";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { dangerousCommandsResources } from "@/i18n/resources/dangerous-commands";
import { agentMemoryResources } from "@/i18n/resources/agent-memory";
import { sandboxToolsResources } from "@/i18n/resources/sandbox-tools";
import { toolApprovalRulesResources } from "@/i18n/resources/tool-approval-rules";
import { agentProtectionsResources } from "@/i18n/resources/agent-protections";
import { credentialPoolResources } from "@/i18n/resources/credential-pool";
import { heartbeatTimingResources } from "@/i18n/resources/heartbeat-timing";
import { documentToolsResources } from "@/i18n/resources/document-tools";
import { sideChatResources } from "@/i18n/resources/side-chat";
import { projectRemovalSchedulesResources } from "@/i18n/resources/project-removal-schedules";
import { watchCompanionResources } from "@/i18n/resources/watch-companion";
import { voicePreviewResources } from "@/i18n/resources/voice-preview";
import { exploreResources } from "@/i18n/resources/explore";
import { botsHeadingsResources } from "@/i18n/resources/bots-headings";
import { replySpeedResources } from "@/i18n/resources/reply-speed";
import { contextHandoffSettingResources } from "@/i18n/resources/context-handoff-setting";
import { chatRecapCompactResources } from "@/i18n/resources/chat-recap-compact";
import { previewSimulatorControlResources } from "@/i18n/resources/preview-simulator-control";
import { failedReplyResources } from "@/i18n/resources/failed-reply";
import { builtInToolsResources } from "@/i18n/resources/built-in-tools";
import { browserPushResources } from "@/i18n/resources/browser-push";
import { botCostHistoryResources } from "@/i18n/resources/bot-cost-history";
import { chatPillsResources } from "@/i18n/resources/chat-pills";
import { settingsTabsResources } from "@/i18n/resources/settings-tabs";
import { agentLimitResources } from "@/i18n/resources/agent-limit";
import { updateWhenIdleResources } from "@/i18n/resources/update-when-idle";
import { connectorOutcomeResources } from "@/i18n/resources/connector-outcome";
import { queueReceiptResources } from "@/i18n/resources/queue-receipt";
import { simulatorsResources } from "@/i18n/resources/simulators";
import { worktreeDirectoryResources } from "@/i18n/resources/worktree-directory";
import { worktreeRetentionResources } from "@/i18n/resources/worktree-retention";
import { agentNotificationsResources } from "@/i18n/resources/agent-notifications";
import { secureKeysResources } from "@/i18n/resources/secure-keys";
import { agentReplyDeliveryResources } from "@/i18n/resources/agent-reply-delivery";
import { orchestrationWorkerPermissionsResources } from "@/i18n/resources/orchestration-worker-permissions";
import { connectionUsageResources } from "@/i18n/resources/connection-usage";
import { deviceListResources } from "@/i18n/resources/device-list";
import { cloudUsageResources } from "@/i18n/resources/cloud-usage";
import { quickAccessResources } from "@/i18n/resources/quick-access";
import { modelCatalogueResources } from "@/i18n/resources/model-catalogue";
import { messageReactionsResources } from "@/i18n/resources/message-reactions";
import { phoneActionsResources } from "@/i18n/resources/phone-actions";
import { computerControlResources } from "@/i18n/resources/computer-control";
import { appBadgeResources } from "@/i18n/resources/app-badge";
import { androidAlertsResources } from "@/i18n/resources/android-alerts";
import { desktopBackgroundResources } from "@/i18n/resources/desktop-background";
import { discordPresenceResources } from "@/i18n/resources/discord-presence";
import { appBackgroundResources } from "@/i18n/resources/app-background";
import { desktopKeyBarResources } from "@/i18n/resources/desktop-key-bar";
import { remoteAudioQualityResources } from "@/i18n/resources/remote-audio-quality";
import { desktopCodecResources } from "@/i18n/resources/desktop-codec";
import { remoteDesktopSessionResources } from "@/i18n/resources/remote-desktop-session";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { recoveredDatabaseResources } from "@/i18n/resources/recovered-database";
import { archivedViewResources } from "@/i18n/resources/archived-view";
import { mergeResources } from "../merge";
import { brandResources } from "@/features/navigation/product-name";
import { localizeResources } from "../localize";
import type { AmbleOverride, AmbleResources } from "./en";

export const zhCNDelta = {
  watchCompanion: watchCompanionResources["zh-CN"],
  voicePreview: voicePreviewResources["zh-CN"],
  botsHeadings: botsHeadingsResources["zh-CN"],
  replySpeed: replySpeedResources["zh-CN"],
  contextHandoffSetting: contextHandoffSettingResources["zh-CN"],
  chatRecapCompact: chatRecapCompactResources["zh-CN"],
  previewSimulatorControl: previewSimulatorControlResources["zh-CN"],
  failedReply: failedReplyResources["zh-CN"],
  builtInTools: builtInToolsResources["zh-CN"],
  botCostHistory: botCostHistoryResources["zh-CN"],
  chatPills: chatPillsResources["zh-CN"],
  settingsTabs: settingsTabsResources["zh-CN"],
  browserPush: browserPushResources["zh-CN"],
  agentLimit: agentLimitResources["zh-CN"],
  updateWhenIdle: updateWhenIdleResources["zh-CN"],
  connectorOutcome: connectorOutcomeResources["zh-CN"],
  queueReceipt: queueReceiptResources["zh-CN"],
  simulators: simulatorsResources["zh-CN"],
  worktreeDirectory: worktreeDirectoryResources["zh-CN"],
  worktreeRetention: worktreeRetentionResources["zh-CN"],
  agentNotifications: agentNotificationsResources["zh-CN"],
  secureKeys: secureKeysResources["zh-CN"],
  agentReplyDelivery: agentReplyDeliveryResources["zh-CN"],
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources["zh-CN"],
  connectionUsage: connectionUsageResources["zh-CN"],
  deviceList: deviceListResources["zh-CN"],
  quickAccess: quickAccessResources["zh-CN"],
  cloudUsage: cloudUsageResources["zh-CN"],
  modelCatalogue: modelCatalogueResources["zh-CN"],
  reactions: messageReactionsResources["zh-CN"],
  computerControl: computerControlResources["zh-CN"],
  phone: phoneActionsResources["zh-CN"],
  appBadge: appBadgeResources["zh-CN"],
  androidAlerts: androidAlertsResources["zh-CN"],
  desktopBackground: desktopBackgroundResources["zh-CN"],
  desktopKeyBar: desktopKeyBarResources["zh-CN"],
  remoteAudioQuality: remoteAudioQualityResources["zh-CN"],
  desktopCodec: desktopCodecResources["zh-CN"],
  remoteDesktopSession: remoteDesktopSessionResources["zh-CN"],
  remoteDesktopViewer: remoteDesktopViewerResources["zh-CN"],
  appBackground: appBackgroundResources["zh-CN"],
  discordPresence: discordPresenceResources["zh-CN"],
  recoveredDatabase: recoveredDatabaseResources["zh-CN"],
  shareIn: shareInResources["zh-CN"],
  sharedChat: sharedChatResources["zh-CN"],
  dangerousCommands: dangerousCommandsResources["zh-CN"],
  sandboxTools: sandboxToolsResources["zh-CN"],
  toolApprovalRules: toolApprovalRulesResources["zh-CN"],
  agentProtections: agentProtectionsResources["zh-CN"],
  agentMemory: agentMemoryResources["zh-CN"],
  credentialPool: credentialPoolResources["zh-CN"],
  heartbeatTiming: heartbeatTimingResources["zh-CN"],
  documentTools: documentToolsResources["zh-CN"],
  sideChat: sideChatResources["zh-CN"],
  projectRemovalSchedules: projectRemovalSchedulesResources["zh-CN"],
  devices: {
    relayPaidHint: "Premium 及以上。免费版通过本地网络或 Tailscale 连接。",
  },
  composer: {
    clientCommands: {
      togglePet: "显示或隐藏悬浮宠物",
      skillLibrary: "浏览现成技能并添加给你的代理",
      delegate: "把这个聊天交给另一个 Bot",
      hatchPet: "根据描述孵化一只新宠物",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign: "已保留一个不是由 Amble 安装的命令。如需卸载，请手动删除。",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        providers: {
          title: "你的代理",
        },
      },
    },
  },
  settings: {
    explore: exploreResources["zh-CN"],
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "速度",
      localVoice: {
        option: "{{name}} · {{language}}，{{gender}}",
        languages: {
          american: "美式英语",
          british: "英式英语",
          spanish: "西班牙语",
          french: "法语",
          hindi: "印地语",
          italian: "意大利语",
          japanese: "日语",
          portuguese: "葡萄牙语",
          chinese: "中文",
          german: "德语",
        },
        addonHint:
          "使用发音附加组件时听起来像母语。没有它时，Amble 会用英语发音朗读拉丁文字，并且无法朗读印地语文字。",
        unsupportedHint:
          "暂不支持日语和中文。Amble 会用英语发音朗读拉丁文字，并且无法朗读这种文字。",
        genders: {
          female: "女性",
          male: "男性",
        },
      },
    },
    host: {
      skills: {
        uninstallMessage:
          "会从此主机上的 ~/.agents、~/.claude、~/.codex 移除所有 Amble 编排 skills。",
        library: {
          title: "可选技能",
          intro: "为代理准备好的现成技能。添加之前均不启用。",
          builtIn: "内置",
          optional: "可选",
          add: "添加",
          view: "查看",
          hide: "收起",
          confirmTitle: "添加 {{name}}？",
          confirmMessage: "{{computer}} 上的代理将可以使用此技能。使用之前只会加载其名称和描述。",
          confirmScripts: "其中包含代理可以运行的脚本。",
          conflict: "你已有一个名为 {{name}} 的技能。未做任何更改。",
          addedToast: "已添加 {{name}}。新建聊天并输入 /{{name}}。",
          addFailed: "无法添加 {{name}}。",
          removeMessage: "你的代理将不再看到此技能。你编辑过的文件会保留。",
          removeFailed: "无法移除 {{name}}。",
          loadFailed: "无法加载技能库。",
        },
        catalog: {
          title: "Skills",
          scope:
            "Installed and bundled skills on {{computer}}. Project skill folders are outside this computer-wide view.",
          scopeProjects:
            "Skills on {{computer}} and in its registered projects. Project skills apply to agents working in that project.",
          projectLabel: "Project: {{project}}",
          computerLabel: "Computer: {{computer}}",
          unsupported: "Update this computer to browse and edit skills.",
          offline: "Connect to this computer to view its skills.",
          offlineDraft:
            "This computer is offline. Your unsaved skill draft will return when it reconnects.",
          ownerOnly: "Only people with Full Access can browse its host-wide skills.",
          search: "Search skills",
          refresh: "Refresh",
          clearSearch: "Clear skill search",
          allProviders: "All agents",
          providerFilter: "Filter skills by agent: {{provider}}",
          resultCount: "{{shown}} of {{total}} skills",
          resetFilters: "Clear filters",
          noResults: "No skills match these filters.",
          loading: "Loading skills…",
          loadFailed: "Could not load skills from this computer.",
          missing: "This skill is no longer available on this computer. Refresh the list.",
          empty: "No matching skills on this computer.",
          choose: "Choose a skill to read its instructions.",
          bundled: "Amble bundled",
          userOwned: "User owned",
          projectOwned: "Project owned",
          installed: "Installed",
          available: "Available",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Skill instructions",
          files: "Related files: {{files}}",
          none: "None",
          readOnlyAccess: "Your connection can read skills but cannot change them.",
          managedHint:
            "Bundled instructions are managed by Amble. Remove this skill from agents or edit your own skill copy.",
          edit: "Edit instructions",
          reload: "Reload latest",
          unsavedDraft: "Save or cancel your draft before choosing another skill.",
          saveFailed: "Could not save skill instructions. Your draft is still here.",
          conflict:
            "This skill changed on the computer. Your draft is still here; Reload latest discards it and opens the current version.",
          removeConflict: "This skill changed on the computer. Refresh it before removing it.",
          removeTitle: "Remove {{name}}?",
          removeManagedEffect:
            "Remove {{name}} from Amble-managed agent skill folders on {{computer}}. The bundled catalog copy remains. The host will confirm every folder it would delete.",
          removeUserEffect:
            "Remove {{name}}'s SKILL.md on {{computer}}. Its companion files remain in the skill folder.",
          removeProjectEffect:
            "Remove {{name}}'s SKILL.md from project {{project}} on {{computer}}. Its companion files remain in the skill folder.",
          removeFailed: "Could not remove the skill. Refresh and try again.",
        },
        updateFallback: "Sync bundled skills to this host.",
      },
    },
    providers: {
      models: {
        hide: "隐藏",
        show: "显示",
        hideAccessibility: "从模型选择器中隐藏 {{name}}",
        showAccessibility: "在模型选择器中显示 {{name}}",
      },
    },
    project: {
      scripts: {
        serviceHint: "Amble 会监管该进程，并分配可用端口",
      },
    },
  },
} satisfies AmbleOverride;

const zhCNBase = mergeResources(ambleZhCN, zhCNDelta);

export const zhCN: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(zhCNBase, zhCNLocalePorted), zhCNPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          zhCNNavPorted,
          mergeResources(
            zhCNWiringPorted,
            mergeResources(
              mergeResources(zhCNRestored, {
                settings: { host: { orchestration: zhCNOrchestrationPorted } },
              }),
              zhCNRepositoryPorted,
            ),
          ),
        ),
      ),
      mergeResources(
        mergeResources(archivedViewResources["zh-CN"], zhCNTranslated),
        zhCNRelease028Gaps,
      ),
    ),
    ambleToolsResources["zh-CN"],
  ),
);

export const zhCNLocalized = localizeResources(zhCN, "zh-CN");
