import type { BotHandoffGate } from "./gate.js";

export interface BotHandoffToolGuardPorts {
  serverId: string;
  gate(callerAgentId: string): Promise<BotHandoffGate | null>;
  /** Every agent id on this computer, to resolve the short prefixes tools accept. */
  agentIds(): Promise<readonly string[]>;
  /** The schedule's target, or null when there is no such schedule. */
  scheduleTarget(scheduleId: string): Promise<{ type: string; agentId?: string } | null>;
}

export class BotHandoffRuleRefusal extends Error {
  readonly code = "BOT_HANDOFF_TARGET_NOT_ALLOWED";
  constructor() {
    super(
      "BOT_HANDOFF_TARGET_NOT_ALLOWED: the owner limits which Bots you can hand work to. Do not retry another way; tell the person.",
    );
  }
}

/** Messages that name an agent. */
const AGENT_MESSAGES = new Set(["send_agent_prompt", "respond_to_permission"]);
/** Would start work no rule can follow: a new Bot or an unlinked scheduled agent. */
const UNBOUND_WORK = new Set(["create_bot", "create_schedule"]);
const SCHEDULE_CHANGES = new Set(["update_schedule", "resume_schedule", "run_schedule_once"]);
const CREATION = new Set(["create_agent", "create_agents"]);
const CROSS_HOST_READS = new Set(["discover", "inspect", "wait"]);
const WATCHED = new Set([
  ...AGENT_MESSAGES,
  ...UNBOUND_WORK,
  ...SCHEDULE_CHANGES,
  ...CREATION,
  "cross_host_agent",
  "update_agent",
]);

type Input = Record<string, unknown>;
const record = (value: unknown): Input =>
  value && typeof value === "object" ? (value as Input) : {};

/** A detached or remote helper would not carry this Bot's rule. */
function leavesTheRule(input: Input, elsewhere: (value: unknown) => boolean): boolean {
  const requests = Array.isArray(input.workers) ? input.workers.map(record) : [input];
  return requests.some(
    (request) =>
      request.detached === true ||
      record(request.relationship).kind === "detached" ||
      elsewhere(request.serverId),
  );
}

/**
 * Applies a Bot's "Can hand work to" rule to every Amble tool that can pass work to another agent.
 * `handoff_to_bot` and `@Name` replies are narrowed in the hand-off allowlist instead. A caller
 * with no rule is untouched.
 */
export function createBotHandoffToolGuard(ports: BotHandoffToolGuardPorts) {
  return async (callerAgentId: string, name: string, raw: unknown): Promise<void> => {
    if (!WATCHED.has(name)) return;
    const gate = await ports.gate(callerAgentId);
    if (!gate) return;
    const input = record(raw);
    const refuse = () => {
      throw new BotHandoffRuleRefusal();
    };
    const elsewhere = (value: unknown) => typeof value === "string" && value !== ports.serverId;
    async function assertTarget(requested: unknown) {
      if (typeof requested !== "string") return refuse();
      const wanted = requested.trim().toLowerCase();
      const ids = await ports.agentIds();
      const exact = ids.filter((id) => id.toLowerCase() === wanted);
      const matches = exact.length
        ? exact
        : ids.filter((id) => id.toLowerCase().startsWith(wanted));
      // No match is left to the tool to report; any match the rule excludes refuses.
      for (const id of matches) if (!(await gate!(id))) refuse();
    }

    if (UNBOUND_WORK.has(name)) refuse();
    if (AGENT_MESSAGES.has(name)) {
      // Bots on another computer cannot be matched against this computer's list.
      if (elsewhere(input.serverId)) refuse();
      await assertTarget(input.agentId);
    }
    if (name === "cross_host_agent" && !CROSS_HOST_READS.has(String(input.operation))) refuse();
    if (SCHEDULE_CHANGES.has(name)) {
      const target = await ports.scheduleTarget(String(input.id ?? input.scheduleId));
      if (target && target.type !== "agent") refuse();
      if (target) await assertTarget(target.agentId);
    }
    if (CREATION.has(name) && leavesTheRule(input, elsewhere)) refuse();
    if (name === "update_agent") {
      // Rewriting these would cut a helper loose from the Bot whose rule it is under.
      const labels = Object.keys(record(input.labels));
      if (labels.some((label) => /^(amble|paseo|lyre)\./.test(label))) refuse();
    }
  };
}
