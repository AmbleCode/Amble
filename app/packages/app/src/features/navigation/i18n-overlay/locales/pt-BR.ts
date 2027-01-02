import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base pt-BR catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { ptBRPorted } from "@/i18n/resources/amble-ported";
import { ptBRNavPorted } from "@/i18n/resources/amble-nav-ported";
import { ptBRWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { ptBRRestored } from "@/i18n/resources/amble-restored-ported";
import { ptBROrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { ptBRRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { ptBRLocalePorted } from "@/i18n/resources/amble-locale-pt-BR";
import { ptBR as amblePtBR } from "@/i18n/resources/pt-BR";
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

export const ptBRDelta = {
  watchCompanion: watchCompanionResources["pt-BR"],
  voicePreview: voicePreviewResources["pt-BR"],
  botsHeadings: botsHeadingsResources["pt-BR"],
  replySpeed: replySpeedResources["pt-BR"],
  contextHandoffSetting: contextHandoffSettingResources["pt-BR"],
  chatRecapCompact: chatRecapCompactResources["pt-BR"],
  previewSimulatorControl: previewSimulatorControlResources["pt-BR"],
  failedReply: failedReplyResources["pt-BR"],
  builtInTools: builtInToolsResources["pt-BR"],
  botCostHistory: botCostHistoryResources["pt-BR"],
  chatPills: chatPillsResources["pt-BR"],
  settingsTabs: settingsTabsResources["pt-BR"],
  browserPush: browserPushResources["pt-BR"],
  agentLimit: agentLimitResources["pt-BR"],
  updateWhenIdle: updateWhenIdleResources["pt-BR"],
  connectorOutcome: connectorOutcomeResources["pt-BR"],
  queueReceipt: queueReceiptResources["pt-BR"],
  simulators: simulatorsResources["pt-BR"],
  worktreeDirectory: worktreeDirectoryResources["pt-BR"],
  worktreeRetention: worktreeRetentionResources["pt-BR"],
  agentNotifications: agentNotificationsResources["pt-BR"],
  secureKeys: secureKeysResources["pt-BR"],
  agentReplyDelivery: agentReplyDeliveryResources["pt-BR"],
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources["pt-BR"],
  connectionUsage: connectionUsageResources["pt-BR"],
  deviceList: deviceListResources["pt-BR"],
  quickAccess: quickAccessResources["pt-BR"],
  cloudUsage: cloudUsageResources["pt-BR"],
  modelCatalogue: modelCatalogueResources["pt-BR"],
  reactions: messageReactionsResources["pt-BR"],
  computerControl: computerControlResources["pt-BR"],
  phone: phoneActionsResources["pt-BR"],
  appBadge: appBadgeResources["pt-BR"],
  androidAlerts: androidAlertsResources["pt-BR"],
  desktopBackground: desktopBackgroundResources["pt-BR"],
  desktopKeyBar: desktopKeyBarResources["pt-BR"],
  remoteAudioQuality: remoteAudioQualityResources["pt-BR"],
  desktopCodec: desktopCodecResources["pt-BR"],
  remoteDesktopSession: remoteDesktopSessionResources["pt-BR"],
  remoteDesktopViewer: remoteDesktopViewerResources["pt-BR"],
  appBackground: appBackgroundResources["pt-BR"],
  discordPresence: discordPresenceResources["pt-BR"],
  recoveredDatabase: recoveredDatabaseResources["pt-BR"],
  shareIn: shareInResources["pt-BR"],
  sharedChat: sharedChatResources["pt-BR"],
  dangerousCommands: dangerousCommandsResources["pt-BR"],
  sandboxTools: sandboxToolsResources["pt-BR"],
  toolApprovalRules: toolApprovalRulesResources["pt-BR"],
  agentProtections: agentProtectionsResources["pt-BR"],
  agentMemory: agentMemoryResources["pt-BR"],
  credentialPool: credentialPoolResources["pt-BR"],
  heartbeatTiming: heartbeatTimingResources["pt-BR"],
  documentTools: documentToolsResources["pt-BR"],
  sideChat: sideChatResources["pt-BR"],
  projectRemovalSchedules: projectRemovalSchedulesResources["pt-BR"],
  devices: {
    relayPaidHint: "Premium e acima. O Free conecta pela sua rede local ou Tailscale.",
  },
  composer: {
    clientCommands: {
      togglePet: "Mostrar ou ocultar o pet flutuante",
      skillLibrary: "Explore habilidades prontas e adicione aos seus agentes",
      delegate: "Passe este chat para outro Bot",
      hatchPet: "Chocar um novo pet a partir de uma descrição",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign:
          "Um comando que o Amble não instalou foi mantido. Remova-o manualmente para desinstalar.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        phone: {
          connectTitle: "Escolha como se conectar",
          connectDocs: "Docs",
          recommended: "Recomendado",
          relay: { title: "Relay" },
        },
        providers: {
          title: "Seus agentes",
        },
      },
    },
  },
  settings: {
    explore: exploreResources["pt-BR"],
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "Velocidade",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Inglês americano",
          british: "Inglês britânico",
          spanish: "Espanhol",
          french: "Francês",
          hindi: "Híndi",
          italian: "Italiano",
          japanese: "Japonês",
          portuguese: "Português",
          chinese: "Chinês",
          german: "Alemão",
        },
        addonHint:
          "Soa natural com o complemento de pronúncia. Sem ele, o Amble lê texto em alfabeto latino com pronúncia inglesa e não consegue ler a escrita híndi.",
        unsupportedHint:
          "Japonês e chinês ainda não são suportados. O Amble lê texto em alfabeto latino com pronúncia inglesa e não consegue ler esta escrita.",
        genders: {
          female: "feminino",
          male: "masculino",
        },
      },
    },
    host: {
      pairDevices: {
        title: "Dispositivos emparelhados",
        rowHint: "Escaneie um QR code ou copie um link para conectar seu telefone a este host",
      },
      skills: {
        uninstallMessage:
          "Remove todas as skills de orquestração do Amble de ~/.agents, ~/.claude e ~/.codex.",
        library: {
          title: "Habilidades opcionais",
          intro: "Habilidades prontas para seus agentes. Nenhuma fica ativa até você adicionar.",
          builtIn: "Incluídas",
          optional: "Opcionais",
          add: "Adicionar",
          view: "Ver",
          hide: "Ocultar",
          confirmTitle: "Adicionar {{name}}?",
          confirmMessage:
            "Seus agentes em {{computer}} poderão usar esta habilidade. Até ela ser usada, só o nome e a descrição são carregados.",
          confirmScripts: "Inclui scripts que seus agentes podem executar.",
          conflict: "Você já tem uma habilidade chamada {{name}}. Nada foi alterado.",
          addedToast: "{{name}} adicionada. Inicie um novo chat e digite /{{name}}.",
          addFailed: "Não foi possível adicionar {{name}}.",
          removeMessage:
            "Seus agentes deixarão de ver esta habilidade. Os arquivos que você editou são mantidos.",
          removeFailed: "Não foi possível remover {{name}}.",
          loadFailed: "Não foi possível carregar a biblioteca de habilidades.",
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
        hide: "Ocultar",
        show: "Mostrar",
        hideAccessibility: "Ocultar {{name}} do seletor de modelos",
        showAccessibility: "Mostrar {{name}} no seletor de modelos",
      },
    },
    project: {
      scripts: {
        serviceHint: "O Amble supervisiona o processo e atribui uma porta disponível",
      },
    },
  },
} satisfies AmbleOverride;

const ptBRBase = mergeResources(amblePtBR, ptBRDelta);

export const ptBR: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(ptBRBase, ptBRLocalePorted), ptBRPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          ptBRNavPorted,
          mergeResources(
            ptBRWiringPorted,
            mergeResources(
              mergeResources(ptBRRestored, {
                settings: { host: { orchestration: ptBROrchestrationPorted } },
              }),
              ptBRRepositoryPorted,
            ),
          ),
        ),
      ),
      archivedViewResources["pt-BR"],
    ),
    ambleToolsResources["pt-BR"],
  ),
);

export const ptBRLocalized = localizeResources(ptBR, "pt-BR");
