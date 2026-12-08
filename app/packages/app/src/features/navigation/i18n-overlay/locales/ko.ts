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
import { ko as paseoKo } from "@/i18n/resources/ko";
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

export const koDelta = {
  watchCompanion: watchCompanionResources["ko"],
  voicePreview: voicePreviewResources.ko,
  botsHeadings: botsHeadingsResources.ko,
  replySpeed: replySpeedResources.ko,
  reactions: messageReactionsResources.ko,
  computerControl: computerControlResources.ko,
  appBadge: appBadgeResources.ko,
  desktopKeyBar: desktopKeyBarResources.ko,
  recoveredDatabase: recoveredDatabaseResources.ko,
  shareIn: shareInResources["ko"],
  sharedChat: sharedChatResources["ko"],
  dangerousCommands: dangerousCommandsResources["ko"],
  credentialPool: credentialPoolResources["ko"],
  heartbeatTiming: heartbeatTimingResources.ko,
  projectRemovalSchedules: projectRemovalSchedulesResources["ko"],
  devices: {
    relayPaidHint: "Premium 이상. Free는 로컬 네트워크 또는 Tailscale로 연결됩니다.",
  },
  composer: {
    clientCommands: {
      togglePet: "플로팅 펫 표시 또는 숨기기",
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

const koBase = mergeResources(paseoKo, koDelta);

export const ko: AmbleResources = brandResources(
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
);

export const koLocalized = localizeResources(ko, "ko");
