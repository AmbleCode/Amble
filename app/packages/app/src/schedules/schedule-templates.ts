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
