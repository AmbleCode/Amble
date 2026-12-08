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
import { fr as paseoFr } from "@/i18n/resources/fr";
import { shareInResources } from "@/i18n/resources/share-in";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { dangerousCommandsResources } from "@/i18n/resources/dangerous-commands";
import { credentialPoolResources } from "@/i18n/resources/credential-pool";
import { heartbeatTimingResources } from "@/i18n/resources/heartbeat-timing";
import { projectRemovalSchedulesResources } from "@/i18n/resources/project-removal-schedules";
import { watchCompanionResources } from "@/i18n/resources/watch-companion";
import { voicePreviewResources } from "@/i18n/resources/voice-preview";
import { botsHeadingsResources } from "@/i18n/resources/bots-headings";
import { replySpeedResources } from "@/i18n/resources/reply-speed";
import { messageReactionsResources } from "@/i18n/resources/message-reactions";
import { computerControlResources } from "@/i18n/resources/computer-control";
import { appBadgeResources } from "@/i18n/resources/app-badge";
import { desktopKeyBarResources } from "@/i18n/resources/desktop-key-bar";
import { recoveredDatabaseResources } from "@/i18n/resources/recovered-database";
import { mergeResources } from "../merge";
import { brandResources } from "@/features/navigation/product-name";
import { localizeResources } from "../localize";
import type { AmbleOverride, AmbleResources } from "./en";

export const frDelta = {
  watchCompanion: watchCompanionResources["fr"],
  voicePreview: voicePreviewResources.fr,
  botsHeadings: botsHeadingsResources.fr,
  replySpeed: replySpeedResources.fr,
  reactions: messageReactionsResources.fr,
  computerControl: computerControlResources.fr,
  appBadge: appBadgeResources.fr,
  desktopKeyBar: desktopKeyBarResources.fr,
  recoveredDatabase: recoveredDatabaseResources.fr,
  shareIn: shareInResources["fr"],
  sharedChat: sharedChatResources["fr"],
  dangerousCommands: dangerousCommandsResources["fr"],
  credentialPool: credentialPoolResources["fr"],
  heartbeatTiming: heartbeatTimingResources.fr,
  projectRemovalSchedules: projectRemovalSchedulesResources["fr"],
  devices: {
    relayPaidHint:
      "Premium et au-delà. L'offre gratuite se connecte par votre réseau local ou Tailscale.",
  },
  composer: {
    clientCommands: {
      togglePet: "Afficher ou masquer l'animal flottant",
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
        marketplace: {
          title: "Skill marketplace",
          description:
            "Popular skills curated by Amble. Open one to read what it does, then review and install it into a project.",
          search: "Search skills",
          clearSearch: "Clear skill search",
          resultCount: "{{shown}} of {{total}} skills",
          noResults: "No skills match this search.",
          clearFilters: "Clear filters",
          installed: "Installed",
          install: "Review & install",
          installAccessibility: "Review and install {{name}}",
          cardHint: "Read the skill, then review and install it into a project",
          viewDetails: "View details",
          viewAccessibility: "View details for {{name}}",
          artwork: "{{name}} artwork",
          back: "All skills",
          covers: "What it covers",
          source: "Source",
          includes: "Includes",
          inspectAccessibility: "Show the SKILL.md for {{name}}",
          fileHint: "Open the file to read what the skill installs",
          fileContents: "SKILL.md for {{name}}",
          hideContents: "Hide SKILL.md",
          installTitle: "Install this skill",
          installHint:
            "Choose a project on {{computer}}. Nothing is written until you review the file and approve the install.",
          project: "Project",
          chooseProject: "Choose a project",
          noProjects: "No active projects on this computer",
          reviewFiles: "Review files",
          reviewHint: "Review where the file will go before approving.",
          destination: "Destination",
          fileNew: "New file",
          fileIdentical: "Already identical — skipped",
          fileConflict: "Conflict — the existing file is preserved",
          conflictHint:
            "A skill with this name already exists in this project. Choose another project, or edit the existing skill in Skills below.",
          approveLabel: "I reviewed this skill's content and source.",
          installSkill: "Install skill",
          changeProject: "Change project",
          installedOn: "Installed on {{computer}}",
          installedHint:
            "This skill is already in the catalog. Open Skills below to edit or remove it.",
          installComplete: "Installed {{name}} in {{project}}. Start a new agent to use it.",
          installReadyHint:
            "New sessions load it from this project: Claude Code reads .claude/skills, and other agents read .agents/skills.",
          installPartial: "Some files were not written. Review the destination and try again.",
          unavailable:
            "Connect to a computer that can install skills, or update {{computer}}, then try again.",
          curated: "Amble curated",
          rowMeta: "{{category}} · {{source}}",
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

const frBase = mergeResources(paseoFr, frDelta);

export const fr: AmbleResources = brandResources(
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
);

export const frLocalized = localizeResources(fr, "fr");
