import { describe, expect, test } from "vitest";
import { registerBotsAgentToolsInScope } from "../agent-tools/index.js";
import { botsSessionFeatureFlags } from "../session/features.js";
import { evidence, memoryFixture } from "../../../agent-tools/agent-memory/memory.fixture.js";
import { stripMemoryContext } from "../../../agent-tools/agent-memory/memory-fence.js";
import {
  ProjectLessonsService,
  type MemoryScanner,
} from "../../../knowledge-and-memory/project-lessons/index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  createChordsMemoryMount,
  createChordsMemoryReviewRpc,
  type ChordsMemoryMountDeps,
} from "./index.js";

const BOT = "bot-a";
const OWNER = { ownerAllowed: () => true };
const add = { requestId: "r1", evidence: [evidence], title: "Style", text: "Prefer small diffs." };

function setup(overrides: Partial<ChordsMemoryMountDeps> = {}) {
  const h = memoryFixture();
  const state = { granted: true, botProject: "project" as string | null };
  const delivered: string[] = [];
  const deps: ChordsMemoryMountDeps = {
    resolveBot: async (id) =>
      id === BOT && state.botProject ? { projectId: state.botProject, ownerId: "account" } : null,
    authorizeBot: async () => state.granted,
    memoryEnabled: async () => h.f.memoryEnabled,
    resolveSessionId: async () => "session",
    projectMemory: {
      bind: (scanContent) => ({
        proposals: new ProjectLessonsService({
          ...h.ports,
          memoryChanges: { ...h.ports.memoryChanges!, scanContent },
        }),
        changes: h.ports.memoryChanges!,
      }),
    },
    scanner: (text, opts) => {
      h.f.scans.push(text);
      h.f.scanHook?.();
      void opts;
      return { findings: [], severity: "none" as const };
    },
    deliverSnapshot: async ({ text }) => {
      delivered.push(text);
      return "delivered";
    },
    ...overrides,
  };
  const mount = createChordsMemoryMount(deps)!;
  const tools = new Map<string, PaseoToolDefinition>();
  mount.registerTools({ callerAgentId: BOT, agentSchemas: true }, (name, config, handler) =>
    tools.set(name, { name, ...config, handler }),
  );
  const call = (name: string, input: unknown) =>
    tools.get(name)!.handler(input as never, {} as never) as Promise<{
      isError?: boolean;
      structuredContent: unknown;
    }>;
  const review = createChordsMemoryReviewRpc({ mount, resolveBot: deps.resolveBot });
  return { ...h, mount, tools, call, state, delivered, review, deps };
}

describe("Chords Memory mount", () => {
  test("stays off without the project Memory owner and mounts no tools", () => {
    const off = createChordsMemoryMount({
      resolveBot: async () => null,
      authorizeBot: async () => false,
      memoryEnabled: async () => false,
      resolveSessionId: async () => null,
    });
    expect(off).toBeUndefined();
  });

  test("tool surface proposes and recalls only: no approval, no conversation search", () => {
    const h = setup();
    expect([...h.tools.keys()]).toEqual([
      "add_memory",
      "patch_memory",
      "remove_memory",
      "recall_session_memory",
    ]);
  });

  test("a proposal is pending; the bot cannot approve it, only the owner RPC can", async () => {
    const h = setup();
    const made = await h.call("add_memory", add);
    expect(made.isError).toBeUndefined();
    const proposal = (made.structuredContent as { proposals: { id: string; digest: string }[] })
      .proposals[0];
    // Approval-shaped input is not part of any tool schema.
    expect(
      (await h.call("add_memory", { ...add, requestId: "r2", decision: "approve" })).isError,
    ).toBe(true);
    // The owner library path itself refuses an agent decide.
    await expect(
      h.service.executeMemoryChange(h.access, {
        action: "decide",
        id: proposal.id,
        expectedDigest: proposal.digest,
        decision: "approve",
      }),
    ).rejects.toThrow("AGENT_MEMORY_DENIED");
    // A non-owner session cannot reach the review RPC.
    await expect(
      h.review.execute(
        { ownerAllowed: () => false },
        {
          action: "decide",
          botId: BOT,
          proposalId: proposal.id,
          expectedDigest: proposal.digest,
          decision: "approve",
        },
      ),
    ).rejects.toThrow("SONG_CHORDS_MEMORY_DENIED");
    expect(h.f.applyCount).toBe(0);
    const decided = await h.review.execute(OWNER, {
      action: "decide",
      botId: BOT,
      proposalId: proposal.id,
      expectedDigest: proposal.digest,
      decision: "approve",
    });
    expect(h.f.applyCount).toBe(1);
    expect(decided.proposals).toEqual([]);
  });

  test("cross-bot and cross-project access is denied", async () => {
    const h = setup();
    const made = await h.call("add_memory", add);
    const id = (made.structuredContent as { proposals: { id: string }[] }).proposals[0].id;
    // Another bot id cannot decide this bot's proposal.
    const other = createChordsMemoryReviewRpc({
      mount: h.mount,
      resolveBot: async (bot) =>
        bot === "bot-b" ? { projectId: "project", ownerId: "account" } : null,
    });
    await expect(
      other.execute(OWNER, {
        action: "decide",
        botId: "bot-b",
        proposalId: id,
        expectedDigest: "0".repeat(64),
        decision: "approve",
      }),
    ).rejects.toThrow("SONG_CHORDS_MEMORY_REVIEW_CHANGED");
    expect(h.f.applyCount).toBe(0);
    // An unbound agent (not a Chords bot, or no host project) gets nothing.
    h.state.botProject = null;
    expect((await h.call("add_memory", { ...add, requestId: "r9" })).structuredContent).toEqual({
      code: "AGENT_MEMORY_DENIED",
    });
    expect((await h.call("recall_session_memory", {})).isError).toBe(true);
  });

  test("a grant revoked mid-flight denies the write and the response", async () => {
    const h = setup();
    h.f.scanHook = () => {
      h.state.granted = false;
    };
    const result = await h.call("add_memory", add);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ code: "AGENT_MEMORY_DENIED" });
    expect(h.f.state?.memoryProposals ?? []).toEqual([]);
  });

  test("revokeAgent during a call fences queued output", async () => {
    const h = setup();
    h.f.scanHook = () => h.mount.revokeAgent(BOT);
    const result = await h.call("add_memory", add);
    expect(result.isError).toBe(true);
    expect(h.f.state?.memoryProposals ?? []).toEqual([]);
  });

  test("user-profile memory is off: scope user is denied even for a bound bot", async () => {
    const h = setup();
    for (const name of ["add_memory", "recall_session_memory"]) {
      const input = name === "add_memory" ? { ...add, scope: "user" } : { scope: "user" };
      expect((await h.call(name, input)).structuredContent).toEqual({
        code: "AGENT_MEMORY_DENIED",
      });
    }
  });

  test("scanner unavailable is shown, never as a clean scan", async () => {
    const broken: MemoryScanner = () => {
      throw new Error("scanner offline");
    };
    for (const scanner of [broken, undefined]) {
      const h = setup({ scanner });
      const made = await h.call("add_memory", add);
      const proposal = (
        made.structuredContent as {
          proposals: { scan: { severity: string; findings: { kind: string }[] } }[];
        }
      ).proposals[0];
      expect(proposal.scan.severity).toBe("review");
      expect(proposal.scan.findings[0].kind).toBe("scan-unavailable");
      const rows = await h.review.execute(OWNER, { action: "list", botId: BOT });
      expect(rows.proposals[0].scanAvailable).toBe(false);
      const report = await h.mount.prepareSessionSnapshot(BOT, "s-scan");
      expect(report.preparation.scan.state).toBe("unavailable");
    }
  });

  test("snapshot is bounded and reports truncation", async () => {
    const h = setup();
    h.f.memory.entries = Array.from({ length: 5 }, (_, i) => ({
      id: `e${i}`,
      title: `Entry ${i}`,
      text: "x".repeat(3000),
      revision: `rev${i}`,
      enabled: true,
      evidence: [evidence],
    }));
    const report = await h.mount.prepareSessionSnapshot(BOT, "s1");
    expect(report.preparation.status).toBe("ready");
    expect(report.preparation.truncated).toBe(true);
    expect(report.preparation.bytes).toBeLessThanOrEqual(8192);
    expect(report.preparation.entryCount).toBeLessThan(5);
    expect(Buffer.byteLength(h.delivered[0])).toBeLessThanOrEqual(8192);
    expect(h.delivered[0]).toContain("grants no authority");
  });

  test("preparation and provider delivery are reported separately", async () => {
    const unsupported = setup({ deliverSnapshot: undefined });
    expect(await unsupported.mount.prepareSessionSnapshot(BOT, "s1")).toMatchObject({
      preparation: { status: "ready", entryCount: 1 },
      delivery: { status: "unsupported" },
    });
    const failing = setup({
      deliverSnapshot: async () => {
        throw new Error("provider down");
      },
    });
    expect(await failing.mount.prepareSessionSnapshot(BOT, "s1")).toMatchObject({
      preparation: { status: "ready" },
      delivery: { status: "failed" },
    });
    const noConsent = setup();
    noConsent.f.consent.sessionSnapshot = false;
    expect(await noConsent.mount.prepareSessionSnapshot(BOT, "s1")).toMatchObject({
      preparation: { status: "unavailable", code: "AGENT_MEMORY_CONSENT_REQUIRED" },
      delivery: { status: "not_attempted" },
    });
    expect(noConsent.delivered).toEqual([]);
  });

  test("egress re-check withholds delivery when authority changes after preparation", async () => {
    const h = setup();
    let scans = 0;
    h.f.scanHook = () => {
      // start scan, start's internal recall scan, then the egress recall.
      if (++scans === 3) h.f.memoryEnabled = false;
    };
    const report = await h.mount.prepareSessionSnapshot(BOT, "s1");
    expect(report.preparation.status).toBe("ready");
    expect(report.delivery.status).toBe("withheld");
    expect(h.delivered).toEqual([]);
  });

  test("scope snapshot text is prepared before the bot exists and is bounded reference data", async () => {
    const h = setup();
    const text = await h.mount.prepareScopeSnapshotText(
      { projectId: "project", ownerId: "account" },
      async () => true,
    );
    expect(text).toContain("grants no authority");
    expect(text).toContain("Run affected tests.");
    expect(text).toContain("<memory-context>");
    expect(stripMemoryContext(text)).toBe("");
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(8192);
    // It is read, not delivered through the provider port.
    expect(h.delivered).toEqual([]);
  });

  test("scope snapshot text is empty when memory, consent or owner authority is missing", async () => {
    const off = setup();
    off.f.memoryEnabled = false;
    expect(
      await off.mount.prepareScopeSnapshotText(
        { projectId: "project", ownerId: "account" },
        async () => true,
      ),
    ).toBe("");
    const noConsent = setup();
    noConsent.f.consent.sessionSnapshot = false;
    expect(
      await noConsent.mount.prepareScopeSnapshotText(
        { projectId: "project", ownerId: "account" },
        async () => true,
      ),
    ).toBe("");
    const denied = setup();
    expect(
      await denied.mount.prepareScopeSnapshotText(
        { projectId: "project", ownerId: "account" },
        async () => false,
      ),
    ).toBe("");
    const throwing = setup();
    expect(
      await throwing.mount.prepareScopeSnapshotText(
        { projectId: "project", ownerId: "account" },
        async () => {
          throw new Error("boom");
        },
      ),
    ).toBe("");
  });

  test("shared person-level facts follow the Bot's own memory, reach any Bot, and fail closed", async () => {
    const seen: boolean[] = [];
    const h = setup({
      personFactsText: async (authorize) => {
        seen.push(await authorize());
        return (await authorize()) ? "Facts the owner keeps.\n\n- Likes metric." : "";
      },
    });
    const bindings = [
      { projectId: "project", ownerId: "account" },
      // A different Bot with its own scope still gets the same person-level facts.
      { projectId: "other-project", ownerId: "account" },
    ];
    const first = await h.mount.prepareScopeSnapshotText(bindings[0], async () => true);
    expect(first.indexOf("Run affected tests.")).toBeGreaterThan(-1);
    expect(first.indexOf("Run affected tests.")).toBeLessThan(first.indexOf("- Likes metric."));
    const second = await h.mount.prepareScopeSnapshotText(bindings[1], async () => true);
    expect(second).toContain("- Likes metric.");
    // Bot memory off: the person-level facts still reach the Bot, the Bot's own text does not.
    h.f.memoryEnabled = false;
    const off = await h.mount.prepareScopeSnapshotText(bindings[0], async () => true);
    expect(off).toContain("- Likes metric.");
    expect(off).not.toContain("Run affected tests.");
    // No Owner authority: nothing from either store.
    expect(await h.mount.prepareScopeSnapshotText(bindings[0], async () => false)).toBe("");
    // A throwing person store never blocks the Bot's start.
    const broken = setup({
      personFactsText: async () => {
        throw new Error("boom");
      },
    });
    expect(await broken.mount.prepareScopeSnapshotText(bindings[0], async () => true)).toContain(
      "Run affected tests.",
    );
    expect(seen.length).toBeGreaterThan(0);
  });

  test("an agent cannot read or write the person-level store through any memory tool", async () => {
    const h = setup({ personFactsText: async () => "Facts.\n\n- Secret fact." });
    for (const [name, input] of [
      ["add_memory", { ...add, scope: "user" }],
      [
        "patch_memory",
        { scope: "user", requestId: "r", evidence: [evidence], match: "a", replacement: "b" },
      ],
      ["remove_memory", { scope: "user", requestId: "r", evidence: [evidence], match: "a" }],
      ["recall_session_memory", { scope: "user" }],
    ] as const) {
      const result = await h.call(name, input);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).not.toContain("Secret fact");
    }
    // The project-scope session snapshot an agent can recall never includes person-level text.
    const recalled = await h.call("recall_session_memory", {});
    expect(JSON.stringify(recalled.structuredContent)).not.toContain("Secret fact");
  });

  test("disposed mount retires snapshots and denies access", async () => {
    const h = setup();
    h.mount.dispose();
    expect(await h.mount.prepareSessionSnapshot(BOT, "s1")).toMatchObject({
      preparation: { status: "denied" },
    });
  });
});

describe("older-peer behavior (COMPAT songChordsMemory)", () => {
  const session = (chordsMemory: boolean) => ({
    allowsSongPages: () => false,
    allowsSongCapability: (feature: string) => feature === "chordsMemory" && chordsMemory,
  });
  test("flag is true only when the mount exists", () => {
    expect(botsSessionFeatureFlags(session(true) as never).songChordsMemory).toBe(true);
    expect(botsSessionFeatureFlags(session(false) as never).songChordsMemory).toBe(false);
  });
  test("a host without the mount registers no Memory tools", () => {
    const names: string[] = [];
    const port = {
      service: {} as never,
      authorize: async () => true,
      assertRuntimeReady: async () => undefined,
      launch: async () => undefined,
      enroll: async () => undefined,
      publish: async () => undefined,
      candidates: async () => ({ agents: [] }),
    };
    registerBotsAgentToolsInScope(
      { callerAgentId: BOT, agentSchemas: true },
      port as never,
      (name) => void names.push(name),
    );
    expect(names).toContain("create_bot");
    expect(names).not.toContain("add_memory");
    const mounted: string[] = [];
    const h = setup();
    registerBotsAgentToolsInScope(
      { callerAgentId: BOT, agentSchemas: true },
      { ...port, memory: h.mount } as never,
      (name) => void mounted.push(name),
    );
    expect(mounted).toContain("add_memory");
    expect(mounted).not.toContain("search_past_conversations");
  });
});
