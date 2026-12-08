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
import { ja as paseoJa } from "@/i18n/resources/ja";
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

export const jaDelta = {
  watchCompanion: watchCompanionResources["ja"],
  voicePreview: voicePreviewResources.ja,
  botsHeadings: botsHeadingsResources.ja,
  replySpeed: replySpeedResources.ja,
  reactions: messageReactionsResources.ja,
  computerControl: computerControlResources.ja,
  appBadge: appBadgeResources.ja,
  desktopKeyBar: desktopKeyBarResources.ja,
  recoveredDatabase: recoveredDatabaseResources.ja,
  shareIn: shareInResources["ja"],
  sharedChat: sharedChatResources["ja"],
  dangerousCommands: dangerousCommandsResources["ja"],
  credentialPool: credentialPoolResources["ja"],
  heartbeatTiming: heartbeatTimingResources.ja,
  projectRemovalSchedules: projectRemovalSchedulesResources["ja"],
  devices: {
    relayPaidHint: "Premium 以上。Free はローカルネットワークまたは Tailscale 経由で接続します。",
  },
  composer: {
    clientCommands: {
      togglePet: "フローティングペットを表示または非表示にする",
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

const jaBase = mergeResources(paseoJa, jaDelta);

export const ja: AmbleResources = brandResources(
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
);

export const jaLocalized = localizeResources(ja, "ja");
