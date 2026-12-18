import type { TFunction } from "i18next";
import { helpCenterEnglish } from "@/i18n/resources/help-center";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";

const LEGACY_ANSWERS: Partial<Record<HelpArticleId, readonly [string, string]>> = {
  overview: ["overviewTitle", "overviewText"],
  connect: ["connectTitle", "connectDefault"],
  project: ["projectTitle", "projectDeveloper"],
  chat: ["chatTitle", "chatDeveloper"],
  preview: ["previewTitle", "previewDeveloper"],
  sharing: ["shareAppTitle", "shareAppDeveloper"],
  account: ["accountQuestion", "accountAnswer"],
  ai: ["aiRowTitle", "aiRowDetail"],
  viewer: ["viewerQuestion", "viewerAnswer"],
  unavailable: ["previewQuestion", "previewAnswer"],
  website: ["shareQuestion", "shareAnswer"],
} as const;

export const HELP_TOPIC_ARTICLES = {
  start: ["overview", "navigation", "interface", "account", "walkthrough", "phone", "desktop"],
  connections: ["connect", "connection-methods", "reconnect", "remote-wake", "viewer", "access"],
  projects: ["project", "workspace", "workspace-start", "archive", "project-tasks"],
  agents: [
    "chat",
    "queued-messages",
    "ai",
    "models",
    "permissions",
    "task-modes",
    "subagents",
    "usage",
    "memory",
    "agent-preview",
    "browser-safety",
  ],
  bot: [
    "bot",
    "bot-settings",
    "spaces",
    "bot-pages",
    "bot-knowledge",
    "bot-research",
    "bot-call",
    "triggers",
  ],
  apps: [
    "preview",
    "preview-controls",
    "sharing",
    "shared-content",
    "shared-chats",
    "publish",
    "remote-desktop",
    "remote-allowance",
  ],
  files: ["files", "changes", "github", "terminal"],
  activity: ["activity", "schedules", "notifications"],
  settings: [
    "settings-search",
    "tools",
    "connections",
    "plugins",
    "terminal-appearance",
    "website",
    "sync",
  ],
  recovery: ["unavailable", "provider-recovery", "diagnostics", "issue-report", "updates"],
} as const satisfies Record<keyof typeof helpCenterEnglish.categories, readonly HelpArticleId[]>;

export type HelpArticleId = keyof typeof helpCenterEnglish.articles;
export type HelpTopicId = keyof typeof HELP_TOPIC_ARTICLES;

export interface HelpArticle {
  id: HelpArticleId;
  title: string;
  text: string;
  steps: string[];
  recovery: string;
}

export interface HelpSection {
  id: HelpTopicId;
  title: string;
  articles: HelpArticle[];
}

export function helpCenterSections(t: TFunction): HelpSection[] {
  return (Object.entries(HELP_TOPIC_ARTICLES) as [HelpTopicId, readonly HelpArticleId[]][]).map(
    ([id, articleIds]) => ({
      id,
      title: t(`helpCenter.categories.${id}`),
      articles: articleIds.map((articleId) => {
        const original = LEGACY_ANSWERS[articleId];
        const key = `helpCenter.articles.${articleId}`;
        return {
          id: articleId,
          title: t(original ? `productHelp.${original[0]}` : `${key}.title`),
          text: t(original ? `productHelp.${original[1]}` : `${key}.text`),
          steps: helpCenterEnglish.articles[articleId].steps.flatMap((_, step) =>
            !areInAppSubscriptionsEnabled() && articleId === "remote-allowance" && step === 2
              ? []
              : [t(`${key}.steps.${step}`)],
          ),
          recovery: t(`${key}.recovery`),
        };
      }),
    }),
  );
}

function normalized(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Search the displayed translation, including answers, without sending questions anywhere. */
export function filterHelpSections(sections: HelpSection[], query: string): HelpSection[] {
  const terms = normalized(query).trim().split(/\s+/u).filter(Boolean);
  if (terms.length === 0) return sections;
  return sections
    .map((section) => ({
      ...section,
      articles: section.articles.filter((article) => {
        const content = normalized(
          [section.title, article.title, article.text, ...article.steps, article.recovery].join(
            " ",
          ),
        );
        return terms.every((term) => content.includes(term));
      }),
    }))
    .filter((section) => section.articles.length > 0);
}
