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
import { zhCN as paseoZhCN } from "@/i18n/resources/zh-CN";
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

export const zhCNDelta = {
  watchCompanion: watchCompanionResources["zh-CN"],
  voicePreview: voicePreviewResources["zh-CN"],
  botsHeadings: botsHeadingsResources["zh-CN"],
  replySpeed: replySpeedResources["zh-CN"],
  reactions: messageReactionsResources["zh-CN"],
  computerControl: computerControlResources["zh-CN"],
  appBadge: appBadgeResources["zh-CN"],
  desktopKeyBar: desktopKeyBarResources["zh-CN"],
  recoveredDatabase: recoveredDatabaseResources["zh-CN"],
  shareIn: shareInResources["zh-CN"],
  sharedChat: sharedChatResources["zh-CN"],
  dangerousCommands: dangerousCommandsResources["zh-CN"],
  credentialPool: credentialPoolResources["zh-CN"],
  heartbeatTiming: heartbeatTimingResources["zh-CN"],
  projectRemovalSchedules: projectRemovalSchedulesResources["zh-CN"],
  devices: {
    relayPaidHint: "Premium 及以上。免费版通过本地网络或 Tailscale 连接。",
  },
  composer: {
    clientCommands: {
      togglePet: "显示或隐藏悬浮宠物",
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
        uninstallMessage: "会从 ~/.agents、~/.claude、~/.codex 移除所有 Amble 编排 skills。",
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

const zhCNBase = mergeResources(paseoZhCN, zhCNDelta);

export const zhCN: AmbleResources = brandResources(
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
);

export const zhCNLocalized = localizeResources(zhCN, "zh-CN");
