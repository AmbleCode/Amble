import type { InitialScheduleDraft } from "./schedule-form-model";

export interface ScheduleTemplate {
  id: string;
  name: string;
  description: string;
  prompt: string;
  expression: string;
}

/** Draft starters only. Integrations and execution remain with the selected host. */
export const SCHEDULE_TEMPLATES: readonly ScheduleTemplate[] = [
  // The first four are adapted from Hermes Agent's starter automations
  // (cron/suggestion_catalog.py at f62d4c15), MIT, Copyright (c) 2025 Nous Research.
  {
    id: "daily-briefing",
    name: "Daily briefing",
    description: "Today's calendar and anything urgent.",
    prompt:
      "Prepare a short morning briefing: today's calendar events and anything urgent waiting on me, such as important unread mail or tasks that are due. Use only the sources connected here and say which ones were unavailable. Do not send messages or change files.",
    expression: "0 8 * * *",
  },
  {
    id: "important-mail",
    name: "Important mail watcher",
    description: "Only the mail that needs you today.",
    prompt:
      "Check my inbox for mail from the last hour. Report only messages that need a reply today, come from someone I work with closely, or mention a deadline. Skip newsletters and notifications. If nothing qualifies, reply with one line saying so. If no mail source is connected, say how to connect one and stop. Do not reply to, move or delete mail.",
    expression: "0 8-18 * * 1-5",
  },
  {
    id: "weekly-review",
    name: "Weekly review",
    description: "What got done, what's open, what's next.",
    prompt:
      "Prepare a brief review of my week: what got done, what is still open, and what is coming next week. Use this project's history and any connected calendar or task tools, and say which were unavailable. Do not send messages or change files.",
    expression: "0 18 * * 0",
  },
  {
    id: "standup-reminder",
    name: "Stand-up reminder",
    description: "Yesterday, today and blockers, ready to read out.",
    prompt:
      "Draft my stand-up update from this project's recent commits, open work and notes: what was done since the last working day, what is planned today, and any blockers. Keep it under ten lines. Do not post it or change files.",
    expression: "45 8 * * 1-5",
  },
  {
    id: "project-briefing",
    name: "Project briefing",
    description: "Catch up on recent changes, open work, and what needs attention.",
    prompt:
      "Prepare a concise briefing for this project. Review recent changes and available project notes. Summarize progress, blockers, and the most useful next steps. Use only available sources and say what you could not check. Do not change files or send messages.",
    expression: "0 9 * * 1-5",
  },
  {
    id: "issue-triage",
    name: "Issue triage",
    description: "Review incoming issues and suggest priorities and next steps.",
    prompt:
      "Review this project's open issues using available project tools. Group bugs and feature requests, flag duplicates or missing information, and suggest priorities and next steps. If issue access is unavailable, explain what is needed. Do not modify issues, post comments, or change files.",
    expression: "0 9 * * 1-5",
  },
  {
    id: "pr-review-digest",
    name: "PR review digest",
    description: "See open pull requests, review status, and what needs attention.",
    prompt:
      "Prepare a pull request digest for this project using available project tools. Summarize open pull requests, review status, failing checks, and items needing attention. Link to source pull requests when available. If access is unavailable, say so. Do not post reviews, merge, or change files.",
    expression: "0 9 * * 1-5",
  },
  {
    id: "dependency-review",
    name: "Dependency review",
    description: "Check for outdated packages, security fixes, and breaking changes.",
    prompt:
      "Review this project's dependency manifests and available advisory information. Identify outdated packages, security fixes, and potential breaking changes. Distinguish verified findings from items needing further checking. Suggest a prioritized update plan without installing packages or changing files.",
    expression: "0 9 * * 1",
  },
  {
    id: "release-notes",
    name: "Release notes draft",
    description: "Turn recent project changes into a readable release summary.",
    prompt:
      "Draft user-facing release notes from this project's changes since the latest release tag. If no release tag is available, summarize the last seven days and state that scope. Group features, fixes, and noteworthy changes, linking to available commits or pull requests. Do not publish or change files.",
    expression: "0 9 * * 1",
  },
  {
    id: "test-health",
    name: "Test health check",
    description: "Find recurring failures and flaky tests in available test reports.",
    prompt:
      "Review this project's available test reports and CI results. Identify recurring failures and evidence of intermittent tests, summarize their impact, and suggest investigation steps. State when reports are missing or a suspected flaky test is unconfirmed. Do not run tests, change files, or modify CI.",
    expression: "0 9 * * 1",
  },
];

export function buildScheduleTemplateDraft(
  template: ScheduleTemplate,
  timezone: string,
): InitialScheduleDraft {
  return {
    name: template.name,
    prompt: template.prompt,
    cadence: { type: "cron", expression: template.expression, timezone },
  };
}
