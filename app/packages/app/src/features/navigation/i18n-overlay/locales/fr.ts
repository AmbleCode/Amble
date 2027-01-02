import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base fr catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { frPorted } from "@/i18n/resources/amble-ported";
import { frNavPorted } from "@/i18n/resources/amble-nav-ported";
import { frWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { frRestored } from "@/i18n/resources/amble-restored-ported";
import { frOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { frRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { frLocalePorted } from "@/i18n/resources/amble-locale-fr";
import { fr as ambleFr } from "@/i18n/resources/fr";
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

export const frDelta = {
  watchCompanion: watchCompanionResources["fr"],
  voicePreview: voicePreviewResources.fr,
  botsHeadings: botsHeadingsResources.fr,
  replySpeed: replySpeedResources.fr,
  contextHandoffSetting: contextHandoffSettingResources.fr,
  chatRecapCompact: chatRecapCompactResources.fr,
  previewSimulatorControl: previewSimulatorControlResources.fr,
  failedReply: failedReplyResources.fr,
  builtInTools: builtInToolsResources.fr,
  botCostHistory: botCostHistoryResources["fr"],
  chatPills: chatPillsResources["fr"],
  settingsTabs: settingsTabsResources.fr,
  browserPush: browserPushResources["fr"],
  agentLimit: agentLimitResources.fr,
  updateWhenIdle: updateWhenIdleResources.fr,
  connectorOutcome: connectorOutcomeResources.fr,
  queueReceipt: queueReceiptResources.fr,
  simulators: simulatorsResources.fr,
  worktreeDirectory: worktreeDirectoryResources.fr,
  worktreeRetention: worktreeRetentionResources.fr,
  agentNotifications: agentNotificationsResources.fr,
  secureKeys: secureKeysResources.fr,
  agentReplyDelivery: agentReplyDeliveryResources.fr,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.fr,
  connectionUsage: connectionUsageResources.fr,
  deviceList: deviceListResources.fr,
  quickAccess: quickAccessResources.fr,
  cloudUsage: cloudUsageResources.fr,
  modelCatalogue: modelCatalogueResources.fr,
  reactions: messageReactionsResources.fr,
  computerControl: computerControlResources.fr,
  phone: phoneActionsResources.fr,
  appBadge: appBadgeResources.fr,
  androidAlerts: androidAlertsResources.fr,
  desktopBackground: desktopBackgroundResources.fr,
  desktopKeyBar: desktopKeyBarResources.fr,
  remoteAudioQuality: remoteAudioQualityResources.fr,
  desktopCodec: desktopCodecResources.fr,
  remoteDesktopSession: remoteDesktopSessionResources.fr,
  remoteDesktopViewer: remoteDesktopViewerResources.fr,
  appBackground: appBackgroundResources.fr,
  discordPresence: discordPresenceResources.fr,
  recoveredDatabase: recoveredDatabaseResources.fr,
  shareIn: shareInResources["fr"],
  sharedChat: sharedChatResources["fr"],
  dangerousCommands: dangerousCommandsResources["fr"],
  sandboxTools: sandboxToolsResources["fr"],
  toolApprovalRules: toolApprovalRulesResources["fr"],
  agentProtections: agentProtectionsResources["fr"],
  agentMemory: agentMemoryResources["fr"],
  credentialPool: credentialPoolResources["fr"],
  heartbeatTiming: heartbeatTimingResources.fr,
  documentTools: documentToolsResources.fr,
  sideChat: sideChatResources.fr,
  projectRemovalSchedules: projectRemovalSchedulesResources["fr"],
  devices: {
    relayPaidHint:
      "Premium et au-delà. L'offre gratuite se connecte par votre réseau local ou Tailscale.",
  },
  composer: {
    clientCommands: {
      togglePet: "Afficher ou masquer l'animal flottant",
      skillLibrary: "Parcourez les compétences prêtes et ajoutez-les à vos agents",
      delegate: "Confier ce chat à un autre Bot",
      hatchPet: "Faire éclore un nouvel animal à partir d'une description",
    },
  },
  desktop: {
    integrations: {
      cli: {
        keptForeign:
          "Une commande qu'Amble n'a pas installée a été conservée. Supprimez-la vous-même pour la désinstaller.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        phone: {
          connectTitle: "Choisir comment se connecter",
          connectDocs: "Docs",
          relay: { title: "Relais" },
          tailscale: { hint: "Nécessite une configuration" },
        },
        providers: {
          title: "Vos agents",
        },
      },
    },
  },
  settings: {
    explore: exploreResources.fr,
    sections: {
      watch: "Apple Watch",
    },
    voice: {
      speed: "Vitesse",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Anglais américain",
          british: "Anglais britannique",
          spanish: "Espagnol",
          french: "Français",
          hindi: "Hindi",
          italian: "Italien",
          japanese: "Japonais",
          portuguese: "Portugais",
          chinese: "Chinois",
          german: "Allemand",
        },
        addonHint:
          "Un rendu naturel avec le module de prononciation. Sans lui, Amble lit le texte en alphabet latin avec une prononciation anglaise et ne peut pas lire l'écriture hindi.",
        unsupportedHint:
          "Le japonais et le chinois ne sont pas encore pris en charge. Amble lit le texte en alphabet latin avec une prononciation anglaise et ne peut pas lire cette écriture.",
        genders: {
          female: "féminin",
          male: "masculin",
        },
      },
    },
    host: {
      pairDevices: {
        title: "Appareils appairés",
      },
      skills: {
        uninstallMessage:
          "Supprime tous les skills d’orchestration Amble de ~/.agents, ~/.claude et ~/.codex sur cet hôte.",
        library: {
          title: "Compétences facultatives",
          intro:
            "Des compétences prêtes pour vos agents. Aucune n’est active tant que vous ne l’ajoutez pas.",
          builtIn: "Intégrées",
          optional: "Facultatives",
          add: "Ajouter",
          view: "Voir",
          hide: "Masquer",
          confirmTitle: "Ajouter {{name}} ?",
          confirmMessage:
            "Vos agents sur {{computer}} pourront utiliser cette compétence. Seuls son nom et sa description sont chargés tant qu’elle n’est pas utilisée.",
          confirmScripts: "Elle contient des scripts que vos agents peuvent exécuter.",
          conflict: "Vous avez déjà une compétence nommée {{name}}. Rien n’a été modifié.",
          addedToast: "{{name}} ajoutée. Ouvrez une nouvelle discussion et tapez /{{name}}.",
          addFailed: "Impossible d’ajouter {{name}}.",
          removeMessage:
            "Vos agents ne verront plus cette compétence. Les fichiers que vous avez modifiés sont conservés.",
          removeFailed: "Impossible de retirer {{name}}.",
          loadFailed: "Impossible de charger la bibliothèque de compétences.",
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
        hide: "Masquer",
        show: "Afficher",
        hideAccessibility: "Masquer {{name}} du sélecteur de modèles",
        showAccessibility: "Afficher {{name}} dans le sélecteur de modèles",
      },
    },
    project: {
      scripts: {
        serviceHint: "Amble supervise le processus et lui attribue un port disponible",
      },
    },
  },
} satisfies AmbleOverride;

const frBase = mergeResources(ambleFr, frDelta);

export const fr: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(frBase, frLocalePorted), frPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          frNavPorted,
          mergeResources(
            frWiringPorted,
            mergeResources(
              mergeResources(frRestored, {
                settings: { host: { orchestration: frOrchestrationPorted } },
              }),
              frRepositoryPorted,
            ),
          ),
        ),
      ),
      archivedViewResources.fr,
    ),
    ambleToolsResources["fr"],
  ),
);

export const frLocalized = localizeResources(fr, "fr");
