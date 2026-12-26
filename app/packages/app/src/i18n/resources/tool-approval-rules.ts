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
  ar: { ...en, short: "اختر الأدوات التي يسمح بها Amble أو يسأل عنها أو يرفضها." },
  es: { ...en, short: "Elige qué herramientas permite Amble, cuáles consulta y cuáles rechaza." },
  fr: { ...en, short: "Choisissez les outils qu’Amble autorise, soumet à confirmation ou refuse." },
  ja: { ...en, short: "Ambleが許可、確認、拒否するツールを選びます。" },
  ko: { ...en, short: "Amble이 허용하거나, 물어보거나, 거부할 도구를 선택하세요." },
  "pt-BR": { ...en, short: "Escolha quais ferramentas o Amble permite, pergunta antes ou recusa." },
  ru: {
    ...en,
    short: "Выберите, какие инструменты Amble разрешает, о каких спрашивает и какие отклоняет.",
  },
  uk: {
    ...en,
    short: "Виберіть, які інструменти Amble дозволяє, про які запитує та які відхиляє.",
  },
  "zh-CN": {
    title: "工具批准规则",
    short: "选择 Amble 允许、询问或拒绝哪些工具。",
    hint: "选择在这台电脑上，Amble 始终允许、始终询问或始终拒绝哪些工具。最严格的匹配规则优先：先拒绝，再询问，最后允许。",
    examples:
      "规则可以是工具名称，或带 * 的模式，例如 Bash 或 mcp__mail__*。使用 tool(argument=pattern) 形式可将其限定到某个值，例如 send_email(to=*@example.com)。",
    empty: "还没有规则。Amble 会像现在一样先询问。",
    verb: { allow: "允许", ask: "询问", deny: "拒绝" },
    remove: "移除规则 {{rule}}",
    removeAction: "移除",
    retry: "重试",
    status: {
      loading: "正在加载这台电脑的规则…",
      failed: "无法读取这台电脑的规则。请重新连接后重试。",
      unreadable: "Amble 无法读取这台电脑上的规则文件，因此匹配的工具会被拒绝，文件不会被更改。",
      invalid: "这不是有效的规则。请使用工具名称或模式，或 tool(argument=pattern) 形式。",
      saveFailed: "无法保存。之前的规则仍然有效。",
      saved: "规则已保存。",
    },
    add: {
      label: "新规则",
      hint: "对下一个匹配的请求生效。",
      placeholder: "mcp__mail__send(to=*@example.com)",
      action: "添加规则",
    },
    expired: {
      title: "未经回答就结束的请求",
      hint: "保存后会添加一条允许规则，供下次使用。不会执行之前的请求。",
      proposal: "将添加的规则：{{rule}}",
      save: "保存为允许规则",
      status: {
        saved: "规则已保存，供下次使用。",
        already_covered: "已有规则涵盖此请求。",
        unknown: "该请求已不在列表中。",
        not_allowed: "此请求无法转为允许规则。",
        not_saved: "无法保存规则。之前的规则仍然有效。",
      },
    },
    test: {
      title: "试用工具调用",
      hint: "查看规则会如何处理某次调用，而不实际执行它。",
      tool: "工具名称",
      args: "参数",
      argsHint: "每行一个 name=value。可选。",
      argsInvalid: "请将每个参数写成 name=value。",
      action: "检查",
      verdict: {
        allow: "无需询问，直接允许。",
        ask: "Amble 会询问。",
        deny: "已拒绝。",
      },
    },
  },
};
