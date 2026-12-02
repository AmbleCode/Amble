import { describe, expect, it, vi } from "vitest";
import type { SongComputerPolicyRequest } from "@getpaseo/protocol/song-computer";
import { SongComputerCallRequestSchema } from "@getpaseo/protocol/song-computer";
import { createBotsSessionHandler, type BotsSessionServices } from "../session/index.js";
import { evaluateComputerChain, parseComputerPolicy, type ComputerPolicy } from "./evaluator.js";
import { ComputerPolicyStoreError } from "./store.js";
import {
  createBotsComputerPolicyRpc,
  type BotsComputerPolicyRpcAccess,
  type BotsComputerPolicyRpcPorts,
} from "./rpc.js";
import { BotsComputerStandingAnswers } from "./standing.js";

const target = { serverId: "host", agentId: "agent-1", dotId: "dot", workspaceId: "/work" };

function standingAnswers() {
  let saved: unknown = null;
  return new BotsComputerStandingAnswers(
    {
      load: async () => structuredClone(saved),
      save: async (value) => {
        saved = structuredClone(value);
      },
    },
    () => 1_000,
  );
}

function fixture(
  options: {
    diagnose?: BotsComputerPolicyRpcPorts["diagnose"];
    scope?: BotsComputerPolicyRpcPorts["scope"];
    standing?: BotsComputerPolicyRpcPorts["standing"];
  } = {},
) {
  const saved = new Map<string, ComputerPolicy>();
  const store = {
    get: vi.fn(async (agentId: string) => saved.get(agentId) ?? null),
    set: vi.fn(
      async (
        agentId: string,
        policy: Omit<ComputerPolicy, "revision">,
        expectedRevision?: number,
      ) => {
        const previous = saved.get(agentId);
        if (expectedRevision !== undefined && (previous?.revision ?? 0) !== expectedRevision)
          throw new ComputerPolicyStoreError("SONG_COMPUTER_POLICY_CONFLICT");
        const next = parseComputerPolicy({ ...policy, revision: (previous?.revision ?? 0) + 1 })!;
        saved.set(agentId, next);
        return next;
      },
    ),
  };
  const prepare = vi.fn(async (_input: unknown) => ({ id: "approval-1", expiresAt: 9_999 }));
  const rpc = createBotsComputerPolicyRpc({
    serverId: "host",
    store,
    approvals: { prepare },
    standing: options.standing,
    diagnose: options.diagnose,
    scope: options.scope ?? (async () => ({ dotId: "dot", workspaceId: "/work" })),
    botName: async () => "Mail Bot",
  });
  const owner: BotsComputerPolicyRpcAccess = {
    ownerId: "owner",
    callerId: "device-1",
    actor: "owner",
    authorize: async () => true,
  };
  return { rpc, store, prepare, saved, owner };
}
const read = (): SongComputerPolicyRequest => ({ action: "policy_read", ...target });
const write = (
  policy: Extract<SongComputerPolicyRequest, { action: "policy_write" }>["policy"],
  expectedRevision = 0,
): SongComputerPolicyRequest => ({ action: "policy_write", ...target, expectedRevision, policy });
const check = (
  url: string,
  extra: Partial<Extract<SongComputerPolicyRequest, { action: "policy_check" }>> = {},
): SongComputerPolicyRequest => ({
  action: "policy_check",
  ...target,
  kind: "navigate",
  url,
  ...extra,
});
const whatIf = (url: string): SongComputerPolicyRequest => ({
  action: "policy_what_if",
  ...target,
  step: "navigate",
  url,
});
const deny = (pattern: string) => ({
  effect: "deny" as const,
  kinds: ["navigate" as const, "interact" as const],
  pattern,
});

describe("computer rules transport", () => {
  it("reads no rules, then what was saved", async () => {
    const f = fixture();
    expect(await f.rpc.execute(f.owner, read())).toMatchObject({
      outcome: "read",
      policy: null,
    });
    await f.rpc.execute(
      f.owner,
      write({ rules: [deny("evil.com")], defaultEffect: "deny", preview: true }),
    );
    const result = await f.rpc.execute(f.owner, read());
    expect(result).toMatchObject({
      outcome: "read",
      policy: { revision: 1, preview: true, rules: [deny("evil.com")] },
    });
  });

  it("only the Owner, for this computer and this Bot, reaches anything", async () => {
    const f = fixture();
    const agent = { ...f.owner, actor: "agent" as const };
    const revoked = { ...f.owner, authorize: async () => false };
    for (const access of [agent, revoked])
      for (const request of [
        read(),
        write({ rules: [deny("a.com")] }),
        check("https://a.com/"),
        whatIf("https://a.com/"),
      ])
        await expect(f.rpc.execute(access, request)).rejects.toThrow("SONG_COMPUTER_DENIED");
    await expect(f.rpc.execute(f.owner, { ...read(), serverId: "other-host" })).rejects.toThrow(
      "SONG_COMPUTER_DENIED",
    );
    expect(f.store.get).not.toHaveBeenCalled();
    expect(f.store.set).not.toHaveBeenCalled();
    expect(f.prepare).not.toHaveBeenCalled();
  });

  it("refuses a Bot that is not enrolled or is bound elsewhere", async () => {
    for (const scope of [
      async () => null,
      async () => ({ dotId: "another-bot", workspaceId: "/work" }),
      async () => ({ dotId: "dot", workspaceId: "/elsewhere" }),
    ]) {
      const f = fixture({ scope });
      await expect(f.rpc.execute(f.owner, read())).rejects.toThrow("SONG_COMPUTER_DENIED");
      await expect(f.rpc.execute(f.owner, write({ rules: [] }))).rejects.toThrow(
        "SONG_COMPUTER_DENIED",
      );
      expect(f.store.get).not.toHaveBeenCalled();
    }
  });

  it("what if answers from the saved rules and records nothing", async () => {
    const f = fixture();
    f.saved.set("agent-1", { revision: 1, rules: [deny("a.com")], defaultEffect: "allow" });
    expect(await f.rpc.execute(f.owner, whatIf("https://a.com/"))).toMatchObject({
      outcome: "what_if",
      whatIf: { verdict: "blocked" },
    });
    expect(f.store.set).not.toHaveBeenCalled();
    expect(f.prepare).not.toHaveBeenCalled();
  });

  it("a conversation with no Bot record says not set up, and reads or saves nothing", async () => {
    const f = fixture({ scope: async () => "not_set_up" });
    for (const request of [read(), write({ rules: [] }), check("https://a.com/")])
      await expect(f.rpc.execute(f.owner, request)).rejects.toThrow("SONG_COMPUTER_NOT_SET_UP");
    expect(f.store.get).not.toHaveBeenCalled();
    expect(f.store.set).not.toHaveBeenCalled();
    expect(f.prepare).not.toHaveBeenCalled();
  });

  it("an Owner revoked during the lookup is told denied, not whether it is set up", async () => {
    let current = true;
    const f = fixture({
      scope: async () => {
        current = false;
        return "not_set_up";
      },
    });
    const access = { ...f.owner, authorize: async () => current };
    await expect(f.rpc.execute(access, read())).rejects.toThrow("SONG_COMPUTER_DENIED");
  });

  it("every refusal and failure logs its code and reason, never the rules", async () => {
    const diagnose = vi.fn();
    const cases: Array<[BotsComputerPolicyRpcPorts["scope"], string, string]> = [
      [async () => null, "SONG_COMPUTER_DENIED", "conversation_unavailable"],
      [async () => "not_set_up", "SONG_COMPUTER_NOT_SET_UP", "bot_not_set_up"],
      [async () => ({ dotId: "x", workspaceId: "/work" }), "SONG_COMPUTER_DENIED", "other_bot"],
      [
        async () => ({ dotId: "dot", workspaceId: "/x" }),
        "SONG_COMPUTER_DENIED",
        "other_workspace",
      ],
    ];
    for (const [scope, code, reason] of cases) {
      diagnose.mockClear();
      const f = fixture({ scope, diagnose });
      const request = write({ rules: [deny("secret.example")] });
      await expect(f.rpc.execute(f.owner, request)).rejects.toThrow(code);
      expect(diagnose).toHaveBeenCalledExactlyOnceWith({
        code,
        reason,
        agentId: "agent-1",
        action: "policy_write",
      });
    }
    const f = fixture({ diagnose });
    await expect(f.rpc.execute(f.owner, { ...read(), serverId: "other" })).rejects.toThrow();
    expect(diagnose).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: "other_computer" }),
    );
    f.store.get.mockRejectedValue(new ComputerPolicyStoreError("SONG_COMPUTER_POLICY_UNAVAILABLE"));
    await expect(f.rpc.execute(f.owner, read())).rejects.toThrow();
    expect(diagnose).toHaveBeenLastCalledWith(
      expect.objectContaining({ code: "SONG_COMPUTER_POLICY_UNAVAILABLE", reason: "failed" }),
    );
  });

  it("a tightening saves at once", async () => {
    const f = fixture();
    // Keeps everything the BASIC policy refuses, so nothing loosens (ADR-0250).
    const result = await f.rpc.execute(
      f.owner,
      write({ rules: [deny("evil.com")], defaultEffect: "deny" }),
    );
    expect(result).toMatchObject({ outcome: "saved", policy: { revision: 1 } });
    expect(f.prepare).not.toHaveBeenCalled();
  });

  it("a loosening saves nothing and prepares the existing Owner approval", async () => {
    const f = fixture();
    f.saved.set("agent-1", { revision: 1, rules: [deny("evil.com")] });
    const result = await f.rpc.execute(f.owner, write({ rules: [] }, 1));
    expect(result).toEqual({
      type: "song_computer_policy",
      target,
      outcome: "awaiting_owner_approval",
      approvalId: "approval-1",
      expiresAt: 9_999,
    });
    expect(f.saved.get("agent-1")!.rules).toHaveLength(1);
    expect(f.prepare).toHaveBeenCalledExactlyOnceWith({
      kind: "computer_policy",
      targetBotId: "agent-1",
      preparedBy: "device-1",
      summary: "Loosen computer rules for Mail Bot",
      stamp: "computer-policy:1",
      payload: { policy: { rules: [] } },
    });
  });

  it("a stale revision is a conflict, not a silent overwrite", async () => {
    const f = fixture();
    f.saved.set("agent-1", { revision: 1, rules: [deny("a.com")] });
    const result = await f.rpc.execute(
      f.owner,
      write({ rules: [deny("a.com"), deny("b.com")] }, 0),
    );
    expect(result).toMatchObject({ outcome: "conflict", revision: 1, policy: { revision: 1 } });
    expect(f.saved.get("agent-1")!.rules).toHaveLength(1);
  });

  it("a rule the engine cannot compile is refused before anything is saved or prepared", async () => {
    const f = fixture();
    for (const pattern of ["", "a*b.com", "https://a.com", "*.com", "a.com/*/x"])
      await expect(f.rpc.execute(f.owner, write({ rules: [deny(pattern)] }))).rejects.toThrow(
        "SONG_COMPUTER_INVALID",
      );
    await expect(
      f.rpc.execute(f.owner, { ...write({ rules: [] }), policy: { rules: [], extra: 1 } } as never),
    ).rejects.toThrow("SONG_COMPUTER_INVALID");
    expect(f.store.set).not.toHaveBeenCalled();
    expect(f.prepare).not.toHaveBeenCalled();
  });

  it("too many waiting approvals keeps its own code", async () => {
    const f = fixture();
    f.saved.set("agent-1", { revision: 1, rules: [deny("a.com")] });
    f.prepare.mockRejectedValueOnce(new Error("OWNER_APPROVAL_LIMIT"));
    await expect(f.rpc.execute(f.owner, write({ rules: [] }, 1))).rejects.toThrow(
      "SONG_COMPUTER_LIMIT",
    );
  });

  it("an unreadable store is unavailable, never no rules", async () => {
    const f = fixture();
    f.store.get.mockRejectedValue(new ComputerPolicyStoreError("SONG_COMPUTER_POLICY_UNAVAILABLE"));
    await expect(f.rpc.execute(f.owner, read())).rejects.toThrow(
      "SONG_COMPUTER_POLICY_UNAVAILABLE",
    );
    await expect(f.rpc.execute(f.owner, check("https://a.com/"))).rejects.toThrow(
      "SONG_COMPUTER_POLICY_UNAVAILABLE",
    );
  });
});

describe("would this be allowed", () => {
  const policy = parseComputerPolicy({
    revision: 1,
    rules: [
      { effect: "deny", kinds: ["navigate"], pattern: "*.evil.com" },
      { effect: "allow", kinds: ["navigate", "interact"], pattern: "good.com/app/*" },
    ],
    defaultEffect: "deny",
  })!;
  const input = { rules: policy.rules, defaultEffect: "deny" as const };

  it("answers exactly what the engine answers for the saved rules", async () => {
    const f = fixture();
    f.saved.set("agent-1", policy);
    const cases: Array<[string, "navigate" | "interact"]> = [
      ["https://x.evil.com/a", "navigate"],
      ["https://good.com/app/home", "navigate"],
      ["https://good.com/app/home", "interact"],
      ["https://other.org/", "navigate"],
      ["ftp://good.com/app/", "navigate"],
      ["not a url", "navigate"],
    ];
    for (const [url, kind] of cases) {
      const result = await f.rpc.execute(f.owner, check(url, { kind }));
      const expected = evaluateComputerChain(policy, kind, [url]);
      expect(result).toMatchObject({
        outcome: "check",
        decision: {
          effect: expected.effect,
          reason: expected.reason,
          ruleIndex: expected.ruleIndex,
        },
      });
    }
    expect(f.saved.get("agent-1")).toBe(policy);
    expect(f.store.set).not.toHaveBeenCalled();
  });

  it("names the deciding rule, the default, or an unparseable address", async () => {
    const f = fixture();
    f.saved.set("agent-1", policy);
    expect(await f.rpc.execute(f.owner, check("https://x.evil.com/"))).toMatchObject({
      decision: { effect: "deny", reason: "rule", ruleIndex: 0 },
    });
    expect(await f.rpc.execute(f.owner, check("https://other.org/"))).toMatchObject({
      decision: { effect: "deny", reason: "default", ruleIndex: null },
    });
    expect(await f.rpc.execute(f.owner, check("ftp://good.com/"))).toMatchObject({
      decision: { effect: "deny", reason: "unparseable_url" },
    });
  });

  it("answers with the BASIC policy for a Bot with nothing saved (ADR-0250)", async () => {
    const f = fixture();
    expect(await f.rpc.execute(f.owner, check("https://anything.example/"))).toMatchObject({
      decision: { effect: "allow", reason: "default", ruleIndex: null },
    });
    expect(await f.rpc.execute(f.owner, check("http://192.168.1.9/"))).toMatchObject({
      decision: { effect: "deny", reason: "default", ruleIndex: null },
    });
  });

  it("uses the Owner's unsaved rules when they are sent, and refuses invalid ones", async () => {
    const f = fixture();
    f.saved.set("agent-1", policy);
    expect(
      await f.rpc.execute(f.owner, check("https://other.org/", { policy: { rules: [] } })),
    ).toMatchObject({ decision: { effect: "allow", reason: "default" } });
    expect(
      await f.rpc.execute(f.owner, check("https://other.org/", { policy: input })),
    ).toMatchObject({ decision: { effect: "deny", reason: "default" } });
    await expect(
      f.rpc.execute(f.owner, check("https://a.com/", { policy: { rules: [deny("*.com")] } })),
    ).rejects.toThrow("SONG_COMPUTER_INVALID");
  });
});

describe("wire and session", () => {
  it("the wire accepts the policy actions and keeps the old grant requests", () => {
    for (const request of [read(), write({ rules: [] }), check("https://a.com/")])
      expect(
        SongComputerCallRequestSchema.safeParse({
          type: "song.computer.request",
          requestId: "r1",
          request,
        }).success,
      ).toBe(true);
    expect(
      SongComputerCallRequestSchema.safeParse({
        type: "song.computer.request",
        requestId: "r1",
        request: { action: "status", ...target },
      }).success,
    ).toBe(true);
    expect(
      SongComputerCallRequestSchema.safeParse({
        type: "song.computer.request",
        requestId: "r1",
        request: { ...read(), policy: {} },
      }).success,
    ).toBe(false);
  });

  const handler = (options: { owner: boolean; execute: ReturnType<typeof vi.fn> }) => {
    const emit = vi.fn();
    const session = createBotsSessionHandler({
      services: { computerPolicy: { execute: options.execute } } as unknown as BotsSessionServices,
      ownerAllowed: () => options.owner,
      callerId: () => "device-1",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    return { session, emit };
  };
  const message = (request: SongComputerPolicyRequest) =>
    ({ type: "song.computer.request", requestId: "r1", request }) as const;

  it("a Viewer never reaches the rules: the service is not called", async () => {
    const execute = vi.fn();
    const { session } = handler({ owner: false, execute });
    for (const request of [read(), write({ rules: [] }), check("https://a.com/")])
      await expect(session.dispatch(message(request))).rejects.toThrow("SONG_COMPUTER_DENIED");
    expect(execute).not.toHaveBeenCalled();
  });

  it("an Owner session routes policy actions to the rules service and replies on the same message", async () => {
    const result = { type: "song_computer_policy", target, outcome: "read", policy: null };
    const execute = vi.fn(async () => result);
    const { session, emit } = handler({ owner: true, execute });
    await session.dispatch(message(read()));
    expect(execute).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith({
      type: "song.computer.response",
      payload: { requestId: "r1", result, error: null },
    });
  });

  it("a failure reaches the client as its own SONG_COMPUTER code", async () => {
    const execute = vi.fn(async () => {
      throw new Error("SONG_COMPUTER_INVALID");
    });
    const { session, emit } = handler({ owner: true, execute });
    await session.dispatch(message(write({ rules: [] })));
    expect(emit).toHaveBeenCalledWith({
      type: "song.computer.response",
      payload: { requestId: "r1", result: null, error: "SONG_COMPUTER_INVALID" },
    });
  });

  it("lists and removes only this Bot's saved answers for the Owner", async () => {
    const standing = standingAnswers();
    await standing.grant("always", {
      agentId: "agent-1",
      host: "example.com",
      verb: "click",
      kind: "delete",
      policyRevision: 0,
    });
    await standing.grant("always", {
      agentId: "agent-2",
      host: "other.example",
      verb: "click",
      kind: "send",
      policyRevision: 0,
    });
    const f = fixture({ standing });
    const listed = await f.rpc.execute(f.owner, read());
    expect(listed.standing).toHaveLength(1);
    expect(listed.standing![0]).toMatchObject({
      host: "example.com",
      verb: "click",
      kind: "delete",
    });
    const removed = await f.rpc.execute(f.owner, {
      action: "policy_revoke_standing",
      ...target,
      standingId: listed.standing![0]!.id,
    });
    expect(removed.standing).toEqual([]);
    // Another Bot's id is not found and removes nothing.
    const stranger = await f.rpc.execute(f.owner, {
      action: "policy_revoke_standing",
      ...target,
      standingId: "not-mine",
    });
    expect(stranger.standing).toEqual([]);
  });
});
