import type { SupportedLocale } from "../locales";

// The owner's per-tool approval rules in the selected computer's Settings. Based on Hermes Agent's
// `approvals.tools` rules (MIT, Nous Research). Other languages show this copy until they are
// translated.
const en = {
  title: "Tool approval rules",
  short: "Choose which tools Amble allows, asks about or refuses.",
  hint: "Choose which tools Amble always allows, always asks about, or always refuses, on this computer. The strictest matching rule wins: refuse, then ask, then allow.",
  examples:
    "A rule is a tool name or a pattern with *, such as Bash or mcp__mail__*. Narrow it to one value with the tool(argument=pattern) form, such as send_email(to=*@example.com).",
  empty: "No rules yet. Amble asks as it does today.",
  verb: { allow: "Allow", ask: "Ask", deny: "Refuse" },
  remove: "Remove rule {{rule}}",
  removeAction: "Remove",
  retry: "Try again",
  status: {
    loading: "Loading this computer’s rules…",
    failed: "Could not read this computer’s rules. Reconnect and try again.",
    unreadable:
      "Amble could not read the rules file on this computer, so matching tools are refused and the file is not changed.",
    invalid: "That is not a rule. Use a tool name or pattern, or the tool(argument=pattern) form.",
    saveFailed: "Could not save. The previous rules are still in effect.",
    saved: "Rule saved.",
  },
  add: {
    label: "New rule",
    hint: "Applies to the next request that matches.",
    placeholder: "mcp__mail__send(to=*@example.com)",
    action: "Add rule",
  },
  expired: {
    title: "Requests that ended without an answer",
    hint: "Saving one adds an allow rule for next time. It does not run the earlier request.",
    proposal: "Rule to add: {{rule}}",
    save: "Save as allow rule",
    status: {
      saved: "Rule saved for next time.",
      already_covered: "A rule already covers this request.",
      unknown: "That request is no longer listed.",
      not_allowed: "This request cannot be turned into an allow rule.",
      not_saved: "Could not save the rule. The previous rules are still in effect.",
    },
  },
  test: {
    title: "Try a tool call",
    hint: "See what the rules would do for a call, without running it.",
    tool: "Tool name",
    args: "Arguments",
    argsHint: "One name=value per line. Optional.",
    argsInvalid: "Write each argument as name=value.",
    action: "Check",
    verdict: {
      allow: "Allowed without asking.",
      ask: "Amble would ask.",
      deny: "Refused.",
    },
  },
};

type Copy = typeof en;

export const toolApprovalRulesResources: Record<SupportedLocale, Copy> = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko: en,
  "pt-BR": en,
  ru: en,
  uk: en,
  "zh-CN": en,
};
