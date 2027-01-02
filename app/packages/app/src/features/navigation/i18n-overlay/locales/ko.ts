import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base ko catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { koPorted } from "@/i18n/resources/amble-ported";
import { koNavPorted } from "@/i18n/resources/amble-nav-ported";
import { koWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { koRestored } from "@/i18n/resources/amble-restored-ported";
import { koOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { koRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { koLocalePorted } from "@/i18n/resources/amble-locale-ko";
import { ko as ambleKo } from "@/i18n/resources/ko";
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

export const koDelta = {
  watchCompanion: watchCompanionResources["ko"],
  voicePreview: voicePreviewResources.ko,
  botsHeadings: botsHeadingsResources.ko,
  replySpeed: replySpeedResources.ko,
  contextHandoffSetting: contextHandoffSettingResources.ko,
  chatRecapCompact: chatRecapCompactResources.ko,
  previewSimulatorControl: previewSimulatorControlResources.ko,
  failedReply: failedReplyResources.ko,
  builtInTools: builtInToolsResources.ko,
  botCostHistory: botCostHistoryResources["ko"],
  chatPills: chatPillsResources["ko"],
  settingsTabs: settingsTabsResources.ko,
  browserPush: browserPushResources["ko"],
  agentLimit: agentLimitResources.ko,
  updateWhenIdle: updateWhenIdleResources.ko,
  connectorOutcome: connectorOutcomeResources.ko,
  queueReceipt: queueReceiptResources.ko,
  simulators: simulatorsResources.ko,
  worktreeDirectory: worktreeDirectoryResources.ko,
  worktreeRetention: worktreeRetentionResources.ko,
  agentNotifications: agentNotificationsResources.ko,
  secureKeys: secureKeysResources.ko,
  agentReplyDelivery: agentReplyDeliveryResources.ko,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.ko,
  connectionUsage: connectionUsageResources.ko,
  deviceList: deviceListResources.ko,
  quickAccess: quickAccessResources.ko,
  cloudUsage: cloudUsageResources.ko,
  modelCatalogue: modelCatalogueResources.ko,
  reactions: messageReactionsResources.ko,
  computerControl: computerControlResources.ko,
  phone: phoneActionsResources.ko,
  appBadge: appBadgeResources.ko,
  androidAlerts: androidAlertsResources.ko,
  desktopBackground: desktopBackgroundResources.ko,
  desktopKeyBar: desktopKeyBarResources.ko,
  remoteAudioQuality: remoteAudioQualityResources.ko,
  desktopCodec: desktopCodecResources.ko,
  remoteDesktopSession: remoteDesktopSessionResources.ko,
  remoteDesktopViewer: remoteDesktopViewerResources.ko,
  appBackground: appBackgroundResources.ko,
  discordPresence: discordPresenceResources.ko,
  recoveredDatabase: recoveredDatabaseResources.ko,
  shareIn: shareInResources["ko"],
  sharedChat: sharedChatResources["ko"],
  dangerousCommands: dangerousCommandsResources["ko"],
  sandboxTools: sandboxToolsResources["ko"],
  toolApprovalRules: toolApprovalRulesResources["ko"],
  agentProtections: agentProtectionsResources["ko"],
  agentMemory: agentMemoryResources["ko"],
  credentialPool: credentialPoolResources["ko"],
  heartbeatTiming: heartbeatTimingResources.ko,
  documentTools: documentToolsResources.ko,
  sideChat: sideChatResources.ko,
  projectRemovalSchedules: projectRemovalSchedulesResources["ko"],
  devices: {
    relayPaidHint: "Premium 이상. Free는 로컬 네트워크 또는 Tailscale로 연결됩니다.",
  },
  composer: {
    clientCommands: {
      togglePet: "플로팅 펫 표시 또는 숨기기",
      skillLibrary: "준비된 스킬을 둘러보고 에이전트에 추가",
      delegate: "이 채팅을 다른 Bot에게 맡기기",
      hatchPet: "설명으로 새 펫 부화시키기",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign: "Amble가 설치하지 않은 명령을 남겨 두었습니다. 제거하려면 직접 삭제하세요.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        providers: {
          title: "에이전트",
        },
      },
    },
  },
  settings: {
    explore: exploreResources.ko,
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "속도",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "미국 영어",
          british: "영국 영어",
          spanish: "스페인어",
          french: "프랑스어",
          hindi: "힌디어",
          italian: "이탈리아어",
          japanese: "일본어",
          portuguese: "포르투갈어",
          chinese: "중국어",
          german: "독일어",
        },
        addonHint:
          "발음 추가 기능을 사용하면 원어민처럼 들립니다. 없으면 Amble은 라틴 문자 텍스트를 영어 발음으로 읽고 힌디 문자는 읽지 못합니다.",
        unsupportedHint:
          "일본어와 중국어는 아직 지원되지 않습니다. Amble은 라틴 문자 텍스트를 영어 발음으로 읽고 이 문자는 읽지 못합니다.",
        genders: {
          female: "여성",
          male: "남성",
        },
      },
    },
    host: {
      skills: {
        uninstallMessage:
          "~/.agents, ~/.claude, ~/.codex에서 모든 Amble 오케스트레이션 스킬을 제거합니다.",
        library: {
          title: "선택 스킬",
          intro: "에이전트용으로 준비된 스킬입니다. 추가하기 전에는 꺼져 있습니다.",
          builtIn: "기본 제공",
          optional: "선택",
          add: "추가",
          view: "보기",
          hide: "숨기기",
          confirmTitle: "{{name}}을(를) 추가할까요?",
          confirmMessage:
            "{{computer}}의 에이전트가 이 스킬을 사용할 수 있게 됩니다. 사용 전에는 이름과 설명만 로드됩니다.",
          confirmScripts: "에이전트가 실행할 수 있는 스크립트가 포함되어 있습니다.",
          conflict: "{{name}}이라는 스킬이 이미 있습니다. 변경된 내용이 없습니다.",
          addedToast: "{{name}}을(를) 추가했습니다. 새 채팅에서 /{{name}}을 입력하세요.",
          addFailed: "{{name}}을(를) 추가하지 못했습니다.",
          removeMessage:
            "에이전트가 이 스킬을 더 이상 보지 않습니다. 직접 수정한 파일은 유지됩니다.",
          removeFailed: "{{name}}을(를) 제거하지 못했습니다.",
          loadFailed: "스킬 라이브러리를 불러오지 못했습니다.",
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
        hide: "숨기기",
        show: "표시",
        hideAccessibility: "모델 선택기에서 {{name}} 숨기기",
        showAccessibility: "모델 선택기에 {{name}} 표시",
      },
    },
    project: {
      scripts: {
        serviceHint: "Amble가 프로세스를 감독하고 사용 가능한 포트를 할당합니다",
      },
    },
  },
} satisfies AmbleOverride;

const koBase = mergeResources(ambleKo, koDelta);

export const ko: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(koBase, koLocalePorted), koPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          koNavPorted,
          mergeResources(
            koWiringPorted,
            mergeResources(
              mergeResources(koRestored, {
                settings: { host: { orchestration: koOrchestrationPorted } },
              }),
              koRepositoryPorted,
            ),
          ),
        ),
      ),
      archivedViewResources.ko,
    ),
    ambleToolsResources["ko"],
  ),
);

export const koLocalized = localizeResources(ko, "ko");
