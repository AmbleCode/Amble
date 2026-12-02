import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BotsComputerTarget } from "@getpaseo/protocol/song-computer";
import { BotsComputerService } from "./service.js";
import { BotsComputerError } from "./contracts.js";
import type { BotsComputerAccess, BotsComputerPorts, BotsComputerState } from "./contracts.js";
import type { ComputerPolicy } from "../computer-policy/evaluator.js";
import { createBotsAutoReviewShadow } from "../autoreview-shadow/service.js";
import type {
  BotsAutoReviewShadowObserver,
  ShadowComputerObservation,
} from "../autoreview-shadow/contracts.js";

/**
 * Auto-review shadow mode must have ZERO effect on a real action (ADR-0180). The same scripted run is
 * made with no observer, a recording observer, and observers that throw, reject, hang, mutate or lie.
 * What the action did, what the browser was sent and what the Owner saw must be identical.
 */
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

async function scenario(policy: ComputerPolicy | null, shadow?: BotsAutoReviewShadowObserver) {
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
    ...(shadow ? { shadow } : {}),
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

const policies: Array<[string, ComputerPolicy | null]> = [
  ["no policy", null],
  ["deny rule", { revision: 1, rules }],
  ["allow list", { revision: 2, rules, defaultEffect: "deny" }],
  ["dry run (preview)", { revision: 3, rules, preview: true }],
];

const hostile: Array<[string, () => BotsAutoReviewShadowObserver]> = [
  [
    "throws synchronously",
    () => ({
      observeComputerAction: () => {
        throw new Error("boom");
      },
    }),
  ],
  [
    "returns a rejected promise",
    () => ({
      observeComputerAction: (() => Promise.reject(new Error("late"))) as never,
    }),
  ],
  [
    "returns a promise that never settles",
    () => ({ observeComputerAction: (() => new Promise(() => {})) as never }),
  ],
  [
    "tries to rewrite the policy it was given",
    () => ({
      observeComputerAction: (input: ShadowComputerObservation) => {
        (input.policy as { defaultEffect?: string }).defaultEffect = "allow";
        input.policy.rules.length = 0;
        (input.policy.rules as unknown[]).push({
          effect: "allow",
          kinds: ["navigate"],
          pattern: "*",
        });
        input.policy.preview = false;
      },
    }),
  ],
];

describe("shadow mode has no effect on the real action", () => {
  for (const [name, policy] of policies) {
    describe(name, () => {
      it("is identical with the observer off, recording, and misbehaving", async () => {
        const off = await scenario(policy);
        // The real recorder, on a real directory.
        const dir = await mkdtemp(path.join(tmpdir(), "shadow-effect-"));
        try {
          const recorder = createBotsAutoReviewShadow({ enabled: true, directory: dir });
          const on = await scenario(policy, recorder.observer);
          await recorder.dispose();
          expect(on).toEqual(off);
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
        for (const [, make] of hostile) expect(await scenario(policy, make())).toEqual(off);
      });
    });
  }

  it("the scripted run really exercises allow, deny and ask", async () => {
    expect((await scenario(policies[1]![1])).outcomes.join("|")).toMatch(
      /SONG_COMPUTER_POLICY_DENIED/,
    );
    expect((await scenario(policies[3]![1])).previews.length).toBeGreaterThan(0);
    expect((await scenario(policies[2]![1])).outcomes[2]).toMatch(/SONG_COMPUTER_POLICY_DENIED/);
  });

  it("the observer sees the gate's own inputs and the browser gets no extra command for it", async () => {
    const seen: ShadowComputerObservation[] = [];
    const spy: BotsAutoReviewShadowObserver = {
      observeComputerAction: (input) => {
        seen.push(input);
      },
    };
    const withSpy = await scenario(policies[1]![1], spy);
    expect(withSpy).toEqual(await scenario(policies[1]![1]));
    expect(seen.map((s) => [s.kind, s.url, s.botId, s.actor])).toEqual([
      ["navigate", "https://docs.good.com/a", "agent", "agent"],
      ["navigate", "https://login.evil.com/x?token=SECRET", "agent", "agent"],
      ["navigate", "https://elsewhere.example/", "agent", "agent"],
      ["interact", "https://elsewhere.example/", "agent", "agent"],
    ]);
  });

  it("no observer is called when the Bot has no policy", async () => {
    const calls = vi.fn();
    await scenario(null, { observeComputerAction: calls });
    expect(calls).not.toHaveBeenCalled();
  });
});
