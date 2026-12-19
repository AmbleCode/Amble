import type { BotAgentBinding } from "@getpaseo/protocol/bot-pages";
import type { BotKnowledgePolicy } from "@getpaseo/protocol/bot-knowledge";
import type { BotCapabilityPolicy, BotDocument } from "@getpaseo/protocol/bots";
import type { BotsKnowledgeAccess, BotsKnowledgeService } from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";

/**
 * Carries the Owner's Research, Memories and Learning switches to each conversation of a Bot.
 *
 * The knowledge tools read a conversation's own policy, which only a chat started in the app used
 * to get. Existing chats, scheduled runs and chats an agent made had none, and adding a Space set
 * an existing policy aside, so the switches were on while every tool answered BOT_KNOWLEDGE_DENIED.
 *
 * A conversation gets only what the Bot's own switch and the Bots defaults both allow, and only once
 * it holds a Space. A choice made for one conversation stands until the Owner moves that switch.
 * Connected apps are not carried: they change which tools a conversation is launched with, so they
 * still start with a new chat.
 */
export interface CapabilityFollowPorts {
  pages: Pick<BotsPagesService, "execute">;
  knowledge: Pick<BotsKnowledgeService, "execute">;
  /** Owner-level access that is also allowed to bind these agents. */
  access: BotsKnowledgeAccess;
  document(): Promise<BotDocument>;
  /** The Bots defaults. Null while this computer was never told them: then nothing is added. */
  defaults(): Promise<BotCapabilityPolicy | null>;
  /** True for a conversation whose exact policy comes from another reviewed grant (Slack). */
  hasOwnGrant(agentId: string): Promise<boolean>;
  /** Host log; codes and ids only. */
  diagnose(code: string, detail: Record<string, string>): void;
}

const SWITCHES = ["research", "memory", "learning"] as const;
type Switch = (typeof SWITCHES)[number];
type Switched = ReadonlySet<Switch>;
const NONE: Switched = new Set();

/** What the Bot's own switches and the defaults both allow. */
export function effectiveCapabilities(
  document: BotDocument,
  defaults: BotCapabilityPolicy | null,
  dotId: string,
): Record<Switch, boolean> {
  const own = document.bots.find((bot) => bot.id === dotId)?.policy;
  const allowed = (key: Switch) => own?.[key] === true && defaults?.[key] === true;
  return {
    research: allowed("research"),
    memory: allowed("memory"),
    learning: allowed("learning"),
  };
}

/** The policy a conversation should have, or null to leave it as it is. */
function nextPolicy(
  current: { policy: BotKnowledgePolicy; stale: boolean } | null,
  wanted: Record<Switch, boolean>,
  switched: Switched,
): BotKnowledgePolicy | null {
  if (!current) {
    const any = SWITCHES.some((key) => wanted[key]);
    return any ? { ...wanted, skillDelivery: false } : null;
  }
  const next = { ...current.policy };
  for (const key of SWITCHES) {
    if (switched.has(key)) next[key] = wanted[key];
    // The Bot's Spaces changed, so this is a new grant: only what its switches allow now.
    else if (current.stale) next[key] = next[key] && wanted[key];
  }
  if (current.stale) next.skillDelivery = false;
  const same = SWITCHES.every((key) => next[key] === current.policy[key]);
  return same && !current.stale ? null : next;
}

export type CapabilityFollow = ReturnType<typeof createCapabilityFollow>;

export function createCapabilityFollow(ports: CapabilityFollowPorts) {
  const { access } = ports;
  let disposed = false;
  let tail: Promise<unknown> = Promise.resolve();
  const report = (error: unknown, agentId?: string) =>
    ports.diagnose("BOT_KNOWLEDGE_FOLLOW_FAILED", {
      ...(agentId ? { agentId } : {}),
      error: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });

  const guarded = async (work: () => Promise<void>) => {
    if (disposed) return;
    try {
      await work();
    } catch (error) {
      report(error);
    }
  };
  /** One change at a time, in the order the Owner made them. */
  const serial = (work: () => Promise<void>) => {
    const run = tail.then(() => guarded(work));
    tail = run;
    return run;
  };

  async function applyOne(
    binding: BotAgentBinding,
    wanted: Record<Switch, boolean>,
    switched: Switched,
  ) {
    const { agentId, dotId } = binding;
    if (!binding.spaceIds.length || (await ports.hasOwnGrant(agentId))) return;
    const read = await ports.knowledge.execute(access, { action: "snapshot", agentId });
    if (read.type !== "snapshot") return;
    const current = read.snapshot.binding;
    if (current && current.dotId !== dotId) return;
    const policy = nextPolicy(
      current && {
        policy: current.policy,
        stale: current.pageBindingRevision !== binding.revision,
      },
      wanted,
      switched,
    );
    if (!policy || disposed) return;
    await ports.knowledge.execute(access, {
      action: "bind_policy",
      agentId,
      expectedRevision: current?.revision ?? 0,
      policy,
    });
  }

  async function apply(
    chosen: (binding: BotAgentBinding) => boolean,
    switchedFor: (dotId: string) => Switched,
  ) {
    const listed = await ports.pages.execute(access, { action: "list_bindings" });
    const bindings = listed.type === "bindings" ? listed.bindings.filter(chosen) : [];
    if (!bindings.length) return;
    const document = await ports.document();
    const defaults = await ports.defaults();
    if (!defaults) return;
    for (const binding of bindings)
      try {
        const wanted = effectiveCapabilities(document, defaults, binding.dotId);
        await applyOne(binding, wanted, switchedFor(binding.dotId));
      } catch (error) {
        report(error, binding.agentId);
      }
  }

  const moved = (before: Record<Switch, boolean>, after: Record<Switch, boolean>): Switched =>
    new Set(SWITCHES.filter((key) => before[key] !== after[key]));

  return {
    /** A conversation's turn ended, after its Spaces were brought up to date. */
    follow: (agentId: string) =>
      serial(() =>
        apply(
          (binding) => binding.agentId === agentId,
          () => NONE,
        ),
      ),
    /** Host start. */
    followAll: () =>
      serial(() =>
        apply(
          () => true,
          () => NONE,
        ),
      ),
    /** The Owner saved the Bots: the switches that moved are applied to that Bot's chats. */
    afterOwnerSave: (previous: BotDocument, next: BotDocument) =>
      serial(async () => {
        const defaults = await ports.defaults();
        if (!defaults) return;
        await apply(
          () => true,
          (dotId) =>
            moved(
              effectiveCapabilities(previous, defaults, dotId),
              effectiveCapabilities(next, defaults, dotId),
            ),
        );
      }),
    /** The defaults moved. The first ones this computer hears of only fill in what is missing. */
    afterDefaults: (previous: BotCapabilityPolicy | null, next: BotCapabilityPolicy) =>
      serial(async () => {
        const document = await ports.document();
        await apply(
          () => true,
          (dotId) =>
            previous
              ? moved(
                  effectiveCapabilities(document, previous, dotId),
                  effectiveCapabilities(document, next, dotId),
                )
              : NONE,
        );
      }),
    dispose() {
      disposed = true;
    },
  };
}
