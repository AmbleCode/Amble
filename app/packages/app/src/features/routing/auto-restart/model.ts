import type { HostLimitPolicy, LimitPolicy } from "@getpaseo/protocol/limit-policy";

/** Matches the host's `features/routing/auto-restart` background-work kind and name prefix. */
export const AUTO_RESTART_KIND = "auto-restart";
const HOST_PREFIX = "Auto Restart: ";

export function findAutoRestart<T extends { kind: string }>(
  items: readonly T[] | null | undefined,
): T | null {
  return items?.find((item) => item.kind === AUTO_RESTART_KIND) ?? null;
}

/** "Auto Restart: will continue at 9:00 PM on Gemini Key" becomes the sentence to show. */
export function autoRestartText(description: string | null): string {
  let text = description ?? "";
  if (text.startsWith(HOST_PREFIX)) text = text.slice(HOST_PREFIX.length);
  if (!text) return "Will continue when the limit resets";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The host default for "When a limit is hit"; `default` is no choice made. */
export type LimitPolicyChoice = LimitPolicy | "default";

export const LIMIT_POLICY_OPTIONS: readonly { value: LimitPolicyChoice; label: string }[] = [
  { value: "default", label: "Switching chats only" },
  { value: "wait", label: "Wait" },
  { value: "switch-then-wait", label: "Switch, then wait" },
  { value: "switch", label: "Switch only" },
  { value: "ask", label: "Ask" },
];

const LIMIT_POLICY_HINTS: Record<LimitPolicyChoice, string> = {
  default:
    "A chat with a switching list moves to its next account, and continues at the soonest reset once every account is limited. Other chats are not continued.",
  wait: "A chat stays on the same account and continues when its usage resets.",
  "switch-then-wait":
    "A chat moves to its next account. When none is left, or it has no switching list, it continues at the soonest reset.",
  switch: "A chat moves to its next account, and never continues on its own.",
  ask: "A chat stops, says when usage returns, and waits for you.",
};

export function limitPolicyChoice(policy: HostLimitPolicy | undefined): LimitPolicyChoice {
  return policy?.default ?? "default";
}

export function limitPolicyHint(choice: LimitPolicyChoice): string {
  return `${LIMIT_POLICY_HINTS[choice]} A chat, workspace or Bot can choose its own.`;
}

/** The host setting with a new default; workspace choices are kept. */
export function withHostLimitPolicy(
  policy: HostLimitPolicy | undefined,
  choice: LimitPolicyChoice,
): HostLimitPolicy {
  const { default: _previous, ...rest } = policy ?? {};
  return choice === "default" ? rest : { ...rest, default: choice };
}
