import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base ar catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { arPorted } from "@/i18n/resources/amble-ported";
import { arNavPorted } from "@/i18n/resources/amble-nav-ported";
import { arWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { arRestored } from "@/i18n/resources/amble-restored-ported";
import { arOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { arRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { arLocalePorted } from "@/i18n/resources/amble-locale-ar";
import { ar as ambleAr } from "@/i18n/resources/ar";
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

export const arDelta = {
  watchCompanion: watchCompanionResources["ar"],
  voicePreview: voicePreviewResources.ar,
  botsHeadings: botsHeadingsResources.ar,
  replySpeed: replySpeedResources.ar,
  contextHandoffSetting: contextHandoffSettingResources.ar,
  chatRecapCompact: chatRecapCompactResources.ar,
  previewSimulatorControl: previewSimulatorControlResources.ar,
  failedReply: failedReplyResources.ar,
  builtInTools: builtInToolsResources.ar,
  botCostHistory: botCostHistoryResources["ar"],
  chatPills: chatPillsResources["ar"],
  settingsTabs: settingsTabsResources.ar,
  browserPush: browserPushResources["ar"],
  agentLimit: agentLimitResources.ar,
  updateWhenIdle: updateWhenIdleResources.ar,
  connectorOutcome: connectorOutcomeResources.ar,
  queueReceipt: queueReceiptResources.ar,
  simulators: simulatorsResources.ar,
  worktreeDirectory: worktreeDirectoryResources.ar,
  worktreeRetention: worktreeRetentionResources.ar,
  agentNotifications: agentNotificationsResources.ar,
  secureKeys: secureKeysResources.ar,
  agentReplyDelivery: agentReplyDeliveryResources.ar,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.ar,
  connectionUsage: connectionUsageResources.ar,
  deviceList: deviceListResources.ar,
  quickAccess: quickAccessResources.ar,
  cloudUsage: cloudUsageResources.ar,
  modelCatalogue: modelCatalogueResources.ar,
  reactions: messageReactionsResources.ar,
  computerControl: computerControlResources.ar,
  phone: phoneActionsResources.ar,
  appBadge: appBadgeResources.ar,
  androidAlerts: androidAlertsResources.ar,
  desktopBackground: desktopBackgroundResources.ar,
  desktopKeyBar: desktopKeyBarResources.ar,
  remoteAudioQuality: remoteAudioQualityResources.ar,
  desktopCodec: desktopCodecResources.ar,
  remoteDesktopSession: remoteDesktopSessionResources.ar,
  remoteDesktopViewer: remoteDesktopViewerResources.ar,
  appBackground: appBackgroundResources.ar,
  discordPresence: discordPresenceResources.ar,
  recoveredDatabase: recoveredDatabaseResources.ar,
  shareIn: shareInResources["ar"],
  sharedChat: sharedChatResources["ar"],
  dangerousCommands: dangerousCommandsResources["ar"],
  sandboxTools: sandboxToolsResources["ar"],
  toolApprovalRules: toolApprovalRulesResources["ar"],
  agentProtections: agentProtectionsResources["ar"],
  agentMemory: agentMemoryResources["ar"],
  credentialPool: credentialPoolResources["ar"],
  heartbeatTiming: heartbeatTimingResources.ar,
  documentTools: documentToolsResources.ar,
  sideChat: sideChatResources.ar,
  projectRemovalSchedules: projectRemovalSchedulesResources["ar"],
  devices: {
    relayPaidHint: "بريميوم وما فوق. تتصل الخطة المجانية عبر شبكتك المحلية أو Tailscale.",
  },
  composer: {
    clientCommands: {
      togglePet: "إظهار الحيوان الأليف العائم أو إخفاؤه",
      skillLibrary: "تصفح المهارات الجاهزة وأضفها إلى وكلائك",
      delegate: "سلّم هذه الدردشة إلى بوت آخر",
      hatchPet: "استنساخ حيوان أليف جديد من وصف",
    },
  },
  desktop: {
    integrations: {
      cli: {
        installFailed: "غير قادر على تثبيت Amble CLI.",
        keptForeign: "تم الإبقاء على أمر لم يثبته Amble. احذفه بنفسك لإلغاء تثبيته.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        providers: {
          title: "وكلاؤك",
        },
      },
    },
  },
  settings: {
    explore: exploreResources.ar,
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "السرعة",
      localVoice: {
        option: "{{name}} · {{language}}، {{gender}}",
        languages: {
          american: "الإنجليزية الأمريكية",
          british: "الإنجليزية البريطانية",
          spanish: "الإسبانية",
          french: "الفرنسية",
          hindi: "الهندية",
          italian: "الإيطالية",
          japanese: "اليابانية",
          portuguese: "البرتغالية",
          chinese: "الصينية",
          german: "الألمانية",
        },
        addonHint:
          "يبدو طبيعيًا مع إضافة النطق. بدونها، يقرأ Amble النص اللاتيني بنطق إنجليزي ولا يستطيع قراءة الكتابة الهندية.",
        unsupportedHint:
          "اليابانية والصينية غير مدعومتين بعد. يقرأ Amble النص اللاتيني بنطق إنجليزي ولا يستطيع قراءة هذه الكتابة.",
        genders: {
          female: "أنثى",
          male: "ذكر",
        },
      },
    },
    host: {
      skills: {
        uninstallMessage: "يزيل جميع مهارات تنسيق Amble من ~/.agents ، ~/.claude ، ~/.codex.",
        library: {
          title: "المهارات الاختيارية",
          intro: "مهارات جاهزة لوكلائك. لا تعمل أي مهارة حتى تضيفها.",
          builtIn: "مدمجة",
          optional: "اختيارية",
          add: "إضافة",
          view: "عرض",
          hide: "إخفاء",
          confirmTitle: "إضافة {{name}}؟",
          confirmMessage:
            "سيتمكن وكلاؤك على {{computer}} من استخدام هذه المهارة. لا يُحمَّل سوى اسمها ووصفها حتى تُستخدم.",
          confirmScripts: "تتضمن سكربتات يمكن لوكلائك تشغيلها.",
          conflict: "لديك بالفعل مهارة باسم {{name}}. لم يتغير شيء.",
          addedToast: "تمت إضافة {{name}}. ابدأ محادثة جديدة واكتب ‎/{{name}}.",
          addFailed: "تعذرت إضافة {{name}}.",
          removeMessage: "لن يرى وكلاؤك هذه المهارة. تبقى الملفات التي عدلتها.",
          removeFailed: "تعذرت إزالة {{name}}.",
          loadFailed: "تعذر تحميل مكتبة المهارات.",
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
        hide: "إخفاء",
        show: "إظهار",
        hideAccessibility: "إخفاء {{name}} من منتقي النماذج",
        showAccessibility: "إظهار {{name}} في منتقي النماذج",
      },
    },
    project: {
      scripts: {
        serviceHint: "يشرف Amble على العملية ويعين منفذًا متاحًا",
      },
    },
  },
} satisfies AmbleOverride;

const arBase = mergeResources(ambleAr, arDelta);

export const ar: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(arBase, arLocalePorted), arPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          arNavPorted,
          mergeResources(
            arWiringPorted,
            mergeResources(
              mergeResources(arRestored, {
                settings: { host: { orchestration: arOrchestrationPorted } },
              }),
              arRepositoryPorted,
            ),
          ),
        ),
      ),
      mergeResources(archivedViewResources.ar, pluralFormResources.ar),
    ),
    ambleToolsResources["ar"],
  ),
);

export const arLocalized = localizeResources(ar, "ar");
