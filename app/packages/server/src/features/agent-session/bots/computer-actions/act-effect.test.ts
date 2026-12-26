import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BotsComputerTarget } from "@getpaseo/protocol/bot-computer";
import { BotsComputerService } from "./service.js";
import { BotsComputerError } from "./contracts.js";
import type { BotsComputerAccess, BotsComputerPorts, BotsComputerState } from "./contracts.js";
import type { ComputerPolicy } from "../computer-policy/evaluator.js";
import { createBotsAutoReviewShadow } from "../autoreview-shadow/service.js";
import { createBotsAutoReviewAct } from "../autoreview-act/service.js";
import {
  ACT_SIGNOFF_ACK,
  ACT_SIGNOFF_FILE,
  type ActDecisionInput,
  type BotsAutoReviewActDecider,
} from "../autoreview-act/contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

/**
 * Auto-review ACT (ADR-0183) must leave the real decision EXACTLY as it is unless every gate holds. The same
 * scripted run is made with no decider, and with the real decider wired but switched off, unsigned, still in
 * its shadow period, tampered, or replaced by one that throws, rejects, lies or tries to rewrite the policy.
 * What the action did, what the browser was sent and what the Owner was asked must be identical. Only the
 * positive case, with every gate holding, differs, and only for the one allowed low-risk page.
 */
const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_800_000_000_000;
const browserId = "11111111-1111-4111-8111-111111111111";
const target: BotsComputerTarget = {
  serverId: "host",
  agentId: "agent",
  dotId: "dot",
  workspaceId: "workspace",
};
const rules: ComputerPolicy["rules"] = [
  { effect: "deny", kinds: ["navigate"], pattern: "*.evil.com" },
  { effect: "allow", kinds: ["navigate", "interact"], pattern: "docs.good.com" },
];
const dryRun: ComputerPolicy = { revision: 3, rules, preview: true };

async function scenario(policy: ComputerPolicy | null, autoReview?: BotsAutoReviewActDecider) {
  let state: BotsComputerState | null = null;
  let tabUrl = "about:blank";
  const sent: string[] = [];
  const broker: BotsComputerPorts["broker"] = {
    execute: vi.fn(async ({ command }) => {
      sent.push(command.command);
      let result: BrowserAutomationResult;
      if (command.command === "list_tabs")
        result = {
          command: "list_tabs",
          tabs: [
            {
              browserId,
              workspaceId: "workspace",
              url: tabUrl,
              title: "t",
              isActive: true,
              isLoading: false,
            },
          ],
        };
      else if (command.command === "snapshot")
        result = {
          command: "snapshot",
          browserId,
          workspaceId: "workspace",
          url: tabUrl,
          title: "t",
          snapshot: '- button "Go" [ref=@e1]',
          format: "aria-yaml",
          truncated: false,
          stats: { nodeCount: 1, refCount: 1, textLength: 10 },
        };
      else if (command.command === "navigate") {
        tabUrl = command.args.url;
        result = { command: "navigate", browserId, url: command.args.url };
      } else if (command.command === "click")
        result = { command: "click", browserId, ref: command.args.ref };
      else throw new Error(`unexpected ${command.command}`);
      return { requestId: "native", ok: true as const, result };
    }),
  };
  const previews: string[] = [];
  const service = new BotsComputerService({
    serverId: "host",
    broker,
    browserEnabled: () => true,
    scope: async () => ({ dotId: "dot", bindingRevision: 1, workspaceId: "workspace", cwd: "/w" }),
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value) => {
        state = structuredClone(value);
      },
    },
    beginOperation: async () => ({
      revision: 1,
      signal: new AbortController().signal,
      assertCurrent: async () => {},
      release: vi.fn(),
    }),
    policy: {
      get: async () => policy,
      preview: async ({ digest }) => {
        previews.push(digest);
        return { approved: false, approvalId: "approval-1", expiresAt: 123 };
      },
      blocked: async () => {},
    },
    now: () => 1_000,
    newId: (() => {
      let n = 0;
      return () => `id-${(n += 1)}`;
    })(),
    ...(autoReview ? { autoReview } : {}),
  });
  const owner: BotsComputerAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
  };
  const agent: BotsComputerAccess = { ...owner, actor: "agent", agentId: "agent" };
  await service.request(owner, { ...target, action: "grant", browserId, expectedRevision: 0 });
  const outcome = async (promise: Promise<{ result: { command: string } }>) => {
    try {
      return (await promise).result.command;
    } catch (error) {
      return error instanceof BotsComputerError
        ? `${error.code}:${JSON.stringify(error.detail ?? null)}`
        : `other:${String(error)}`;
    }
  };
  sent.length = 0;
  const outcomes: string[] = [];
  outcomes.push(
    await outcome(
      service.action(agent, target, { action: "navigate", url: "https://docs.good.com/a" }),
    ),
  );
  outcomes.push(
    await outcome(
      service.action(agent, target, {
        action: "navigate",
        url: "https://login.evil.com/x?token=SECRET",
      }),
    ),
  );
  outcomes.push(
    await outcome(
      service.action(agent, target, { action: "navigate", url: "https://elsewhere.example/" }),
    ),
  );
  const snapshot = await service.action(agent, target, { action: "snapshot" });
  outcomes.push(snapshot.result.command);
  outcomes.push(
    await outcome(
      service.action(agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: snapshot.snapshotId!,
      } as never),
    ),
  );
  return {
    outcomes,
    sent,
    previews,
    journal: state!.journal.map((entry) => ({ action: entry.action, status: entry.status })),
  };
}

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => removeTempDir(dir)));
});

async function realAct(
  options: {
    days?: number;
    observed?: number;
    signed?: boolean;
    enable?: boolean;
    tamper?: boolean;
  } = {},
) {
  const dir = await createTempDir("act-effect-", { cleanup: "manual" });
  dirs.push(dir);
  const clock = { now: T0 - (options.days ?? 8) * DAY };
  const shadow = createBotsAutoReviewShadow({
    enabled: true,
    directory: dir,
    now: () => clock.now,
  });
  for (let n = 0; n < (options.observed ?? 100); n += 1)
    shadow.observer!.observeComputerAction({
      botId: "agent",
      actor: "agent",
      kind: "navigate",
      url: "https://docs.good.com/a",
      residentUrl: null,
      policy: dryRun,
    });
  await shadow.flush();
  clock.now = T0;
  if (options.signed !== false)
    await writeFile(
      path.join(dir, ACT_SIGNOFF_FILE),
      JSON.stringify({
        version: 1,
        scope: "autoreview-act",
        signedOffBy: "t",
        signedOffAt: "2026-11-23",
        acknowledgement: ACT_SIGNOFF_ACK,
      }),
    );
  const act = createBotsAutoReviewAct({ directory: dir, log: shadow.log, now: () => clock.now });
  if (options.enable !== false && options.signed !== false)
    await act.enable("agent", { maxPerHour: 5, maxPerDay: 20 });
  if (options.tamper) await writeFile(path.join(dir, "head.json"), "{}");
  return { act, dir, shadow };
}

const noop = () => undefined;
const hostile: Array<[string, () => BotsAutoReviewActDecider]> = [
  [
    "throws synchronously",
    () => ({
      tryAutoAllow: () => {
        throw new Error("boom");
      },
      noteOwnerAnswered: () => {
        throw new Error("boom");
      },
    }),
  ],
  [
    "rejects",
    () => ({ tryAutoAllow: () => Promise.reject(new Error("late")), noteOwnerAnswered: noop }),
  ],
  [
    "answers with something that is not the boolean true",
    () => ({ tryAutoAllow: (async () => "yes") as never, noteOwnerAnswered: noop }),
  ],
  ["answers 1", () => ({ tryAutoAllow: (async () => 1) as never, noteOwnerAnswered: noop })],
  ["answers false", () => ({ tryAutoAllow: async () => false, noteOwnerAnswered: noop })],
  [
    "tries to rewrite the policy it was given",
    () => ({
      tryAutoAllow: async (input: ActDecisionInput) => {
        (input.policy as { defaultEffect?: string }).defaultEffect = "allow";
        input.policy.rules.length = 0;
        input.policy.preview = false;
        return false;
      },
      noteOwnerAnswered: noop,
    }),
  ],
];

describe("auto-review act leaves the real decision alone unless every gate holds", () => {
  it("the scripted run really exercises deny, ask and a held low-risk page", async () => {
    const base = await scenario(dryRun);
    expect(base.outcomes[0]).toMatch(/BOT_COMPUTER_APPROVAL_REQUIRED/);
    expect(base.outcomes[1]).toMatch(/BOT_COMPUTER_POLICY_DENIED/);
    expect(base.previews).toHaveLength(3);
  });

  it("is identical with the decider absent, wired but off, unsigned, in its shadow period, tampered, or misbehaving", async () => {
    const base = await scenario(dryRun);
    const variants: Array<[string, Parameters<typeof realAct>[0]]> = [
      ["not enabled", { enable: false }],
      ["no sign-off", { signed: false }],
      ["6 days", { days: 6 }],
      ["99 actions", { observed: 99 }],
      ["no history", { observed: 0 }],
      ["tampered anchor", { tamper: true }],
    ];
    for (const [name, options] of variants) {
      const { act } = await realAct(options);
      expect(await scenario(dryRun, act), name).toEqual(base);
    }
    const unsigned = await realAct();
    await rm(path.join(unsigned.dir, ACT_SIGNOFF_FILE));
    expect(await scenario(dryRun, unsigned.act), "sign-off removed").toEqual(base);
    for (const [name, make] of hostile) expect(await scenario(dryRun, make()), name).toEqual(base);
  }, 120_000);

  it("without a dry run, or without a policy, the decider is never consulted", async () => {
    const calls = vi.fn(async () => true);
    const spy = { tryAutoAllow: calls, noteOwnerAnswered: noop };
    for (const policy of [
      null,
      { revision: 1, rules },
      { revision: 2, rules, defaultEffect: "deny" as const },
    ])
      expect(await scenario(policy, spy)).toEqual(await scenario(policy));
    expect(calls).not.toHaveBeenCalled();
  });

  it("a decider that says yes can only skip the ask: a denied address stays denied", async () => {
    const yes = { tryAutoAllow: async () => true, noteOwnerAnswered: noop };
    const base = await scenario(dryRun);
    const run = await scenario(dryRun, yes);
    expect(run.outcomes[1]).toBe(base.outcomes[1]);
    expect(run.outcomes[1]).toMatch(/BOT_COMPUTER_POLICY_DENIED/);
  });

  it("every gate holding allows only the one low-risk page, records its digest, and still asks about the rest", async () => {
    const base = await scenario(dryRun);
    const { act, shadow } = await realAct();
    const seen: ActDecisionInput[] = [];
    const wrapped: BotsAutoReviewActDecider = {
      tryAutoAllow: (input) => {
        seen.push(input);
        return act.tryAutoAllow(input);
      },
      noteOwnerAnswered: (id) => act.noteOwnerAnswered(id),
    };
    const run = await scenario(dryRun, wrapped);
    expect(run.outcomes[0]).toBe("navigate");
    expect(run.outcomes.slice(1, 4)).toEqual(base.outcomes.slice(1, 4));
    // The page really opened, so the click is now on it; it still asks.
    expect(run.outcomes[4]).toMatch(/BOT_COMPUTER_APPROVAL_REQUIRED.*"kind":"interact"/);
    // The Owner was not asked about the allowed page, and was asked about the rest, with the same digests.
    expect(run.previews).toHaveLength(2);
    expect(run.previews[0]).toBe(base.previews[1]);
    expect(seen[0]!.digest).toBe(base.previews[0]);
    expect(seen.map((s) => s.kind)).toEqual(["navigate", "navigate", "interact"]);
    const snapshot = await shadow.log!.snapshot();
    const allowed = snapshot.records.filter((r) => "type" in r && r.event === "allow");
    expect(allowed).toHaveLength(1);
    expect(allowed[0]).toMatchObject({ digest: base.previews[0], kind: "navigate" });
    expect(run.sent.filter((c) => c === "navigate")).toHaveLength(1);
    expect(base.sent.filter((c) => c === "navigate")).toHaveLength(0);
  });
});
