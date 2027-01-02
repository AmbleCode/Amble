import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base ru catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { ruPorted } from "@/i18n/resources/amble-ported";
import { ruNavPorted } from "@/i18n/resources/amble-nav-ported";
import { ruWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { ruRestored } from "@/i18n/resources/amble-restored-ported";
import { ruOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { ruRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { ruLocalePorted } from "@/i18n/resources/amble-locale-ru";
import { ru as ambleRu } from "@/i18n/resources/ru";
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
import { pluralFormResources } from "@/i18n/resources/plural-forms";
import { mergeResources } from "../merge";
import { brandResources } from "@/features/navigation/product-name";
import { localizeResources } from "../localize";
import type { AmbleOverride, AmbleResources } from "./en";

export const ruDelta = {
  watchCompanion: watchCompanionResources["ru"],
  voicePreview: voicePreviewResources.ru,
  botsHeadings: botsHeadingsResources.ru,
  replySpeed: replySpeedResources.ru,
  contextHandoffSetting: contextHandoffSettingResources.ru,
  chatRecapCompact: chatRecapCompactResources.ru,
  previewSimulatorControl: previewSimulatorControlResources.ru,
  failedReply: failedReplyResources.ru,
  builtInTools: builtInToolsResources.ru,
  botCostHistory: botCostHistoryResources["ru"],
  chatPills: chatPillsResources["ru"],
  settingsTabs: settingsTabsResources.ru,
  browserPush: browserPushResources["ru"],
  agentLimit: agentLimitResources.ru,
  updateWhenIdle: updateWhenIdleResources.ru,
  connectorOutcome: connectorOutcomeResources.ru,
  queueReceipt: queueReceiptResources.ru,
  simulators: simulatorsResources.ru,
  worktreeDirectory: worktreeDirectoryResources.ru,
  worktreeRetention: worktreeRetentionResources.ru,
  agentNotifications: agentNotificationsResources.ru,
  secureKeys: secureKeysResources.ru,
  agentReplyDelivery: agentReplyDeliveryResources.ru,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.ru,
  connectionUsage: connectionUsageResources.ru,
  deviceList: deviceListResources.ru,
  quickAccess: quickAccessResources.ru,
  cloudUsage: cloudUsageResources.ru,
  modelCatalogue: modelCatalogueResources.ru,
  reactions: messageReactionsResources.ru,
  computerControl: computerControlResources.ru,
  phone: phoneActionsResources.ru,
  appBadge: appBadgeResources.ru,
  androidAlerts: androidAlertsResources.ru,
  desktopBackground: desktopBackgroundResources.ru,
  desktopKeyBar: desktopKeyBarResources.ru,
  remoteAudioQuality: remoteAudioQualityResources.ru,
  desktopCodec: desktopCodecResources.ru,
  remoteDesktopSession: remoteDesktopSessionResources.ru,
  remoteDesktopViewer: remoteDesktopViewerResources.ru,
  appBackground: appBackgroundResources.ru,
  discordPresence: discordPresenceResources.ru,
  recoveredDatabase: recoveredDatabaseResources.ru,
  shareIn: shareInResources["ru"],
  sharedChat: sharedChatResources["ru"],
  dangerousCommands: dangerousCommandsResources["ru"],
  sandboxTools: sandboxToolsResources["ru"],
  toolApprovalRules: toolApprovalRulesResources["ru"],
  agentProtections: agentProtectionsResources["ru"],
  agentMemory: agentMemoryResources["ru"],
  credentialPool: credentialPoolResources["ru"],
  heartbeatTiming: heartbeatTimingResources.ru,
  documentTools: documentToolsResources.ru,
  sideChat: sideChatResources.ru,
  projectRemovalSchedules: projectRemovalSchedulesResources["ru"],
  devices: {
    relayPaidHint:
      "Premium и выше. Бесплатный план подключается через локальную сеть или Tailscale.",
  },
  composer: {
    clientCommands: {
      togglePet: "Показать или скрыть плавающего питомца",
      skillLibrary: "Найти готовые навыки и добавить их агентам",
      delegate: "Передать этот чат другому боту",
      hatchPet: "Вывести нового питомца по описанию",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign:
          "Команда, установленная не Amble, оставлена. Чтобы удалить её, сделайте это вручную.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        providers: {
          title: "Ваши агенты",
        },
      },
    },
  },
  settings: {
    explore: exploreResources.ru,
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "Скорость",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Американский английский",
          british: "Британский английский",
          spanish: "Испанский",
          french: "Французский",
          hindi: "Хинди",
          italian: "Итальянский",
          japanese: "Японский",
          portuguese: "Португальский",
          chinese: "Китайский",
          german: "Немецкий",
        },
        addonHint:
          "Звучит естественно с дополнением для произношения. Без него Amble читает текст латиницей с английским произношением и не может читать письмо хинди.",
        unsupportedHint:
          "Японский и китайский пока не поддерживаются. Amble читает текст латиницей с английским произношением и не может читать это письмо.",
        genders: {
          female: "женский",
          male: "мужской",
        },
      },
    },
    host: {
      skills: {
        uninstallMessage:
          "Удаляет все навыки оркестрации Amble из ~/.agents, ~/.claude и ~/.codex на этом хосте.",
      },
    },
    providers: {
      models: {
        hide: "Скрыть",
        show: "Показать",
        hideAccessibility: "Скрыть {{name}} из списка моделей",
        showAccessibility: "Показать {{name}} в списке моделей",
      },
    },
    project: {
      scripts: {
        serviceHint: "Amble управляет процессом и назначает доступный порт.",
      },
    },
  },
} satisfies AmbleOverride;

const ruBase = mergeResources(ambleRu, ruDelta);

export const ru: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(ruBase, ruLocalePorted), ruPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          ruNavPorted,
          mergeResources(
            ruWiringPorted,
            mergeResources(
              mergeResources(ruRestored, {
                settings: { host: { orchestration: ruOrchestrationPorted } },
              }),
              ruRepositoryPorted,
            ),
          ),
        ),
      ),
      mergeResources(archivedViewResources.ru, pluralFormResources.ru),
    ),
    ambleToolsResources["ru"],
  ),
);

export const ruLocalized = localizeResources(ru, "ru");
