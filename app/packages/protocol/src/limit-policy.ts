import { z } from "zod";

/** Chat label naming what Amble does when the chat hits a usage limit. */
export const LIMIT_POLICY_LABEL = "amble.limits.policy";

/**
 * "When a limit is hit":
 * - `wait`: stay on the account and continue when its usage resets.
 * - `switch-then-wait`: move to another account in the chat's switching list; when none is left,
 *   continue at the soonest reset. A chat with nothing to switch to waits.
 * - `switch`: move to another account; never continue on its own.
 * - `ask`: say when usage returns and leave the choice to the person.
 */
export const LIMIT_POLICIES = ["wait", "switch-then-wait", "switch", "ask"] as const;
export const LimitPolicySchema = z.enum(LIMIT_POLICIES);
export type LimitPolicy = z.infer<typeof LimitPolicySchema>;

/** The host's choices: a default for every chat, and per-workspace ones over it. */
export const HostLimitPolicySchema = z.object({
  default: LimitPolicySchema.optional(),
  workspaces: z.record(z.string().min(1), LimitPolicySchema).optional(),
});
export type HostLimitPolicy = z.infer<typeof HostLimitPolicySchema>;

export type LimitPolicyScope = "chat" | "workspace" | "bot" | "host";

export function parseLimitPolicy(value: unknown): LimitPolicy | null {
  const parsed = LimitPolicySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The policy that applies to a chat: its own label, then its workspace's, then its Bot's label,
 * then the host default. Null when none chose one.
 */
export function resolveLimitPolicy(input: {
  chat?: Readonly<Record<string, unknown>> | null;
  workspace?: unknown;
  bot?: Readonly<Record<string, unknown>> | null;
  host?: unknown;
}): { policy: LimitPolicy; scope: LimitPolicyScope } | null {
  const candidates: [LimitPolicyScope, unknown][] = [
    ["chat", input.chat?.[LIMIT_POLICY_LABEL]],
    ["workspace", input.workspace],
    ["bot", input.bot?.[LIMIT_POLICY_LABEL]],
    ["host", input.host],
  ];
  for (const [scope, value] of candidates) {
    const policy = parseLimitPolicy(value);
    if (policy) return { policy, scope };
  }
  return null;
}

/** Whether the policy continues a chat by itself once usage is back. */
export function waitsOnLimit(policy: LimitPolicy | null | undefined): boolean {
  return policy === "wait" || policy === "switch-then-wait";
}
