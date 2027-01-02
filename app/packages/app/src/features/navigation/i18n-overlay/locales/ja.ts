import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base ja catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { jaPorted } from "@/i18n/resources/amble-ported";
import { jaNavPorted } from "@/i18n/resources/amble-nav-ported";
import { jaWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { jaRestored } from "@/i18n/resources/amble-restored-ported";
import { jaOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { jaRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { jaLocalePorted } from "@/i18n/resources/amble-locale-ja";
import { ja as ambleJa } from "@/i18n/resources/ja";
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

export const jaDelta = {
  watchCompanion: watchCompanionResources["ja"],
  voicePreview: voicePreviewResources.ja,
  botsHeadings: botsHeadingsResources.ja,
  replySpeed: replySpeedResources.ja,
  contextHandoffSetting: contextHandoffSettingResources.ja,
  chatRecapCompact: chatRecapCompactResources.ja,
  previewSimulatorControl: previewSimulatorControlResources.ja,
  failedReply: failedReplyResources.ja,
  builtInTools: builtInToolsResources.ja,
  botCostHistory: botCostHistoryResources["ja"],
  chatPills: chatPillsResources["ja"],
  settingsTabs: settingsTabsResources.ja,
  browserPush: browserPushResources["ja"],
  agentLimit: agentLimitResources.ja,
  updateWhenIdle: updateWhenIdleResources.ja,
  connectorOutcome: connectorOutcomeResources.ja,
  queueReceipt: queueReceiptResources.ja,
  simulators: simulatorsResources.ja,
  worktreeDirectory: worktreeDirectoryResources.ja,
  worktreeRetention: worktreeRetentionResources.ja,
  agentNotifications: agentNotificationsResources.ja,
  secureKeys: secureKeysResources.ja,
  agentReplyDelivery: agentReplyDeliveryResources.ja,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.ja,
  connectionUsage: connectionUsageResources.ja,
  deviceList: deviceListResources.ja,
  quickAccess: quickAccessResources.ja,
  cloudUsage: cloudUsageResources.ja,
  modelCatalogue: modelCatalogueResources.ja,
  reactions: messageReactionsResources.ja,
  computerControl: computerControlResources.ja,
  phone: phoneActionsResources.ja,
  appBadge: appBadgeResources.ja,
  androidAlerts: androidAlertsResources.ja,
  desktopBackground: desktopBackgroundResources.ja,
  desktopKeyBar: desktopKeyBarResources.ja,
  remoteAudioQuality: remoteAudioQualityResources.ja,
  desktopCodec: desktopCodecResources.ja,
  remoteDesktopSession: remoteDesktopSessionResources.ja,
  remoteDesktopViewer: remoteDesktopViewerResources.ja,
  appBackground: appBackgroundResources.ja,
  discordPresence: discordPresenceResources.ja,
  recoveredDatabase: recoveredDatabaseResources.ja,
  shareIn: shareInResources["ja"],
  sharedChat: sharedChatResources["ja"],
  dangerousCommands: dangerousCommandsResources["ja"],
  sandboxTools: sandboxToolsResources["ja"],
  toolApprovalRules: toolApprovalRulesResources["ja"],
  agentProtections: agentProtectionsResources["ja"],
  agentMemory: agentMemoryResources["ja"],
  credentialPool: credentialPoolResources["ja"],
  heartbeatTiming: heartbeatTimingResources.ja,
  documentTools: documentToolsResources.ja,
  sideChat: sideChatResources.ja,
  projectRemovalSchedules: projectRemovalSchedulesResources["ja"],
  devices: {
    relayPaidHint: "Premium 以上。Free はローカルネットワークまたは Tailscale 経由で接続します。",
  },
  composer: {
    clientCommands: {
      togglePet: "フローティングペットを表示または非表示にする",
      skillLibrary: "すぐ使えるスキルを探してエージェントに追加",
      delegate: "このチャットを別のBotに任せる",
      hatchPet: "説明から新しいペットを孵化させる",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign:
          "Amble がインストールしていないコマンドを残しました。アンインストールするには手動で削除してください。",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        providers: {
          title: "エージェント",
        },
      },
    },
  },
  settings: {
    explore: exploreResources.ja,
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "速度",
      localVoice: {
        option: "{{name}} · {{language}}、{{gender}}",
        languages: {
          american: "アメリカ英語",
          british: "イギリス英語",
          spanish: "スペイン語",
          french: "フランス語",
          hindi: "ヒンディー語",
          italian: "イタリア語",
          japanese: "日本語",
          portuguese: "ポルトガル語",
          chinese: "中国語",
          german: "ドイツ語",
        },
        addonHint:
          "発音アドオンを使うとネイティブのように聞こえます。ない場合、Amble はラテン文字のテキストを英語の発音で読み上げ、ヒンディー文字は読めません。",
        unsupportedHint:
          "日本語と中国語はまだサポートされていません。Amble はラテン文字のテキストを英語の発音で読み上げ、この文字は読めません。",
        genders: {
          female: "女性",
          male: "男性",
        },
      },
    },
    host: {
      skills: {
        uninstallMessage:
          "~/.agents、~/.claude、~/.codexからすべてのAmbleオーケストレーションスキルを削除します。",
        library: {
          title: "オプションのスキル",
          intro: "エージェント用のすぐ使えるスキルです。追加するまでオフです。",
          builtIn: "標準",
          optional: "オプション",
          add: "追加",
          view: "表示",
          hide: "隠す",
          confirmTitle: "{{name}} を追加しますか？",
          confirmMessage:
            "{{computer}} のエージェントがこのスキルを使えるようになります。使われるまでは名前と説明だけが読み込まれます。",
          confirmScripts: "エージェントが実行できるスクリプトを含みます。",
          conflict: "{{name}} という名前のスキルがすでにあります。何も変更していません。",
          addedToast: "{{name}} を追加しました。新しいチャットで /{{name}} と入力してください。",
          addFailed: "{{name}} を追加できませんでした。",
          removeMessage:
            "エージェントはこのスキルを参照しなくなります。編集したファイルは残ります。",
          removeFailed: "{{name}} を削除できませんでした。",
          loadFailed: "スキルライブラリを読み込めませんでした。",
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
        hide: "非表示",
        show: "表示",
        hideAccessibility: "モデルピッカーから{{name}}を非表示にする",
        showAccessibility: "モデルピッカーに{{name}}を表示する",
      },
    },
    project: {
      scripts: {
        serviceHint: "Ambleがプロセスを監督し、利用可能なポートを割り当てます",
      },
    },
  },
} satisfies AmbleOverride;

const jaBase = mergeResources(ambleJa, jaDelta);

export const ja: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(jaBase, jaLocalePorted), jaPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          jaNavPorted,
          mergeResources(
            jaWiringPorted,
            mergeResources(
              mergeResources(jaRestored, {
                settings: { host: { orchestration: jaOrchestrationPorted } },
              }),
              jaRepositoryPorted,
            ),
          ),
        ),
      ),
      archivedViewResources.ja,
    ),
    ambleToolsResources["ja"],
  ),
);

export const jaLocalized = localizeResources(ja, "ja");
