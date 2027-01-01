import { describe, expect, it, vi } from "vitest";
import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BotsComputerTarget } from "@getpaseo/protocol/bot-computer";
import { setAmbleGatesOff } from "../../../safety/amble-permissions/index.js";
import { basicComputerPolicy } from "../computer-policy/index.js";
import { BotsComputerService } from "./service.js";
import { createBotsComputerBrowserGuard } from "./guard.js";
import type { BotsComputerAccess, BotsComputerPorts, BotsComputerState } from "./contracts.js";

const browserId = "11111111-1111-4111-8111-111111111111";
const target: BotsComputerTarget = {
  serverId: "host",
  agentId: "agent",
  dotId: "dot",
  workspaceId: "workspace",
};
function fixture(
  options: Partial<Pick<BotsComputerPorts, "audit" | "policy" | "asksPayments">> = {},
) {
  let state: BotsComputerState | null = null;
  let authorized = true;
  let authorizationHook: (() => Promise<void>) | null = null;
  let enabled = true;
  let bindingRevision = 1;
  let now = 1000;
  let text = '- button "Send" [ref=@e1]';
  let workspaceId = "workspace";
  let paused = false;
  let runtimeRevision = 1;
  const abort = new AbortController();
  let intercept: (() => Promise<void>) | null = null;
  const broker: BotsComputerPorts["broker"] = {
    execute: vi.fn(async ({ command }) => {
      if (intercept) await intercept();
      let result: BrowserAutomationResult;
      if (command.command === "list_tabs")
        result = {
          command: "list_tabs",
          tabs: [
            {
              browserId,
              workspaceId,
              url: "https://private.test/?secret=SECRET",
              title: "SECRET",
              isActive: true,
              isLoading: false,
            },
          ],
        };
      else if (command.command === "snapshot")
        result = {
          command: "snapshot",
          browserId,
          workspaceId,
          url: "https://private.test/?secret=SECRET",
          title: "SECRET",
          snapshot: text,
          format: "aria-yaml",
          truncated: false,
          stats: { nodeCount: 1, refCount: 1, textLength: text.length },
        };
      else if (command.command === "click")
        result = { command: "click", browserId, ref: command.args.ref };
      else if (command.command === "fill")
        result = { command: "fill", browserId, ref: command.args.ref };
      else if (command.command === "navigate")
        result = { command: "navigate", browserId, url: command.args.url };
      else if (command.command === "keypress")
        result = { command: "keypress", browserId, key: command.args.key };
      else if (command.command === "scroll")
        result = { command: "scroll", browserId, deltaX: 0, deltaY: command.args.deltaY };
      else
        result = {
          command: "screenshot",
          browserId,
          mimeType: "image/png",
          dataBase64: "cG5n",
          width: 10,
          height: 10,
        };
      return { requestId: "native", ok: true as const, result };
    }),
  };
  const owner: BotsComputerAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => {
      await authorizationHook?.();
      return authorized;
    },
  };
  const agent: BotsComputerAccess = { ...owner, actor: "agent", agentId: "agent" };
  const service = new BotsComputerService({
    serverId: "host",
    broker,
    browserEnabled: () => enabled,
    audit: options.audit,
    policy: options.policy,
    asksPayments: options.asksPayments,
    scope: async (_access, id) =>
      id === "agent" ? { dotId: "dot", bindingRevision, workspaceId, cwd: "/allowed" } : null,
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value) => {
        state = structuredClone(value);
      },
    },
    beginOperation: async () => {
      if (paused) throw new Error("BOT_RUNTIME_PAUSED");
      return {
        revision: runtimeRevision,
        signal: abort.signal,
        assertCurrent: async () => {
          if (paused || abort.signal.aborted) throw new Error("BOT_RUNTIME_PAUSED");
        },
        release: vi.fn(),
      };
    },
    now: () => now,
  });
  const grant = () =>
    service.request(owner, { ...target, action: "grant", browserId, expectedRevision: 0 });
  const snapshot = () => service.action(agent, target, { action: "snapshot" });
  return {
    service,
    owner,
    agent,
    broker,
    grant,
    snapshot,
    setPage: (value: string) => {
      text = value;
    },
    state: () => state!,
    authorize: (value: boolean) => {
      authorized = value;
    },
    authorizationHook: (hook: (() => Promise<void>) | null) => {
      authorizationHook = hook;
    },
    enable: (value: boolean) => {
      enabled = value;
    },
    rebind: () => {
      bindingRevision++;
    },
    clock: (value: number) => {
      now = value;
    },
    content: (value: string) => {
      text = value;
    },
    moveWorkspace: (value: string) => {
      workspaceId = value;
    },
    pause: () => {
      paused = true;
      abort.abort();
    },
    resumeCycle: () => {
      runtimeRevision += 2;
    },
    intercept: (fn: (() => Promise<void>) | null) => {
      intercept = fn;
    },
  };
}
describe("Bot specialist browser authority", () => {
  it("selection without explicit grant cannot execute", async () => {
    const f = fixture();
    await expect(f.snapshot()).rejects.toThrow("BOT_COMPUTER_DENIED");
    expect(f.broker.execute).not.toHaveBeenCalled();
  });
  it("agent cannot issue owner grants", async () => {
    const f = fixture();
    await expect(
      f.service.request(f.agent, { ...target, action: "grant", browserId, expectedRevision: 0 }),
    ).rejects.toThrow("BOT_COMPUTER_DENIED");
  });
  it("host browser policy is still required for grants", async () => {
    const f = fixture();
    f.enable(false);
    await expect(f.grant()).rejects.toThrow("BOT_COMPUTER_BROWSER_DISABLED");
  });
  it("grant is constrained to the current canonical workspace and tab", async () => {
    const f = fixture();
    f.moveWorkspace("elsewhere");
    await expect(f.grant()).rejects.toThrow("BOT_COMPUTER_DENIED");
  });
  it("accepts a fresh snapshot once, forwards exact workspace and redacts journal", async () => {
    const f = fixture();
    await f.grant();
    const snapshot = await f.snapshot();
    const output = await f.service.action(f.agent, target, {
      action: "type",
      snapshotId: snapshot.snapshotId!,
      ref: "@e1",
      text: "TOP_SECRET_PASSWORD",
    });
    expect(output.entry.status).toBe("succeeded");
    expect(f.broker.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({
        agentId: "agent",
        workspaceId: "workspace",
        cwd: "/allowed",
        command: { command: "fill", args: { browserId, ref: "@e1", value: "TOP_SECRET_PASSWORD" } },
      }),
    );
    expect(JSON.stringify(f.state())).not.toMatch(/SECRET|private\.test|@e1|\/allowed/);
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        snapshotId: snapshot.snapshotId!,
        ref: "@e1",
      }),
    ).rejects.toThrow("BOT_COMPUTER_STALE_SNAPSHOT");
  });
  it("audits page-changing actions by name only, before they run, and skips reads", async () => {
    const order: string[] = [];
    const started: Array<Record<string, unknown>> = [];
    const failed: unknown[] = [];
    const f = fixture({
      audit: {
        startRun: vi.fn(async (binding) => {
          order.push("audit");
          started.push(binding as unknown as Record<string, unknown>);
          return `run-${started.length}`;
        }),
        failRun: vi.fn(async (_id, reason) => {
          failed.push(reason);
        }),
      },
    });
    (f.broker.execute as ReturnType<typeof vi.fn>).mockImplementation(
      ((impl) => async (input: { command: { command: string } }) => {
        if (["fill", "click"].includes(input.command.command)) order.push(input.command.command);
        return impl(input);
      })(f.broker.execute.getMockImplementation()!),
    );
    await f.grant();
    const snapshot = await f.snapshot();
    expect(started).toHaveLength(0);
    await f.service.action(f.agent, target, {
      action: "type",
      snapshotId: snapshot.snapshotId!,
      ref: "@e1",
      text: "TOP_SECRET_PASSWORD",
    });
    expect(started).toEqual([
      {
        botId: "agent",
        initiator: { kind: "agent", sourceId: "agent" },
        action: "computer.type",
      },
    ]);
    expect(order).toEqual(["audit", "fill"]);
    expect(JSON.stringify(started)).not.toMatch(/SECRET|private\.test|@e1/);
    expect(failed).toHaveLength(0);
  });
  it("does not run the action when the audit row cannot be written", async () => {
    const f = fixture({
      audit: {
        startRun: vi.fn(async () => {
          throw new Error("BOT_RUN_AUDIT_UNAVAILABLE");
        }),
        failRun: vi.fn(async () => {}),
      },
    });
    await f.grant();
    const snapshot = await f.snapshot();
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        snapshotId: snapshot.snapshotId!,
        ref: "@e1",
      }),
    ).rejects.toThrow("BOT_AUDIT_UNAVAILABLE");
    expect(f.broker.execute).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ command: "click" }) }),
    );
  });
  it("requires a fresh receipt for keyboard and scroll inputs", async () => {
    const f = fixture();
    await f.grant();
    await expect(
      f.service.action(f.agent, target, {
        action: "key",
        key: "Enter",
        snapshotId: "11111111-1111-4111-8111-111111111111",
      }),
    ).rejects.toThrow("BOT_COMPUTER_STALE_SNAPSHOT");
    const result = await f.snapshot();
    await f.service.action(f.agent, target, {
      action: "scroll",
      deltaY: 100,
      snapshotId: result.snapshotId!,
    });
  });
  it("rejects expired receipts", async () => {
    const f = fixture();
    await f.grant();
    const result = await f.snapshot();
    f.clock(31001);
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: result.snapshotId!,
      }),
    ).rejects.toThrow("BOT_COMPUTER_STALE_SNAPSHOT");
  });
  it("rechecks the real snapshot before input and rejects changed pages", async () => {
    const f = fixture();
    await f.grant();
    const result = await f.snapshot();
    f.content('- button "Delete" [ref=@e1]');
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: result.snapshotId!,
      }),
    ).rejects.toThrow("BOT_COMPUTER_STALE_SNAPSHOT");
    expect(
      vi.mocked(f.broker.execute).mock.calls.some(([input]) => input.command.command === "click"),
    ).toBe(false);
  });
  it.each(["pause", "revoke"] as const)(
    "%s while final dispatch authorization is pending prevents native input",
    async (ending) => {
      const f = fixture();
      await f.grant();
      const snapshot = await f.snapshot();
      let freshSnapshotReturned = false;
      let authorizationAfterSnapshot = 0;
      let release!: () => void;
      let entered!: () => void;
      const waiting = new Promise<void>((resolve) => {
        entered = resolve;
      });
      f.intercept(async () => {
        freshSnapshotReturned = true;
      });
      // Start counting only after the fresh comparison snapshot returns, not list_tabs.
      const original = vi.mocked(f.broker.execute).getMockImplementation()!;
      vi.mocked(f.broker.execute).mockImplementation(async (input) => {
        const result = await original(input);
        if (input.command.command !== "snapshot") freshSnapshotReturned = false;
        return result;
      });
      f.authorizationHook(async () => {
        if (!freshSnapshotReturned || ++authorizationAfterSnapshot !== 6) return;
        entered();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      });
      const pending = f.service.action(f.agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: snapshot.snapshotId!,
      });
      await waiting;
      if (ending === "pause") f.pause();
      else await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 1 });
      release();
      await expect(pending).rejects.toThrow("BOT_COMPUTER_CANCELLED");
      expect(
        vi.mocked(f.broker.execute).mock.calls.some(([input]) => input.command.command === "click"),
      ).toBe(false);
    },
  );
  it("snapshot receipts never survive canonical specialist rebinding", async () => {
    const f = fixture();
    await f.grant();
    const result = await f.snapshot();
    f.rebind();
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: result.snapshotId!,
      }),
    ).rejects.toThrow("BOT_COMPUTER_DENIED");
  });
  it("pause and resume invalidate an otherwise fresh snapshot", async () => {
    const f = fixture();
    await f.grant();
    const result = await f.snapshot();
    f.resumeCycle();
    await expect(
      f.service.action(f.agent, target, {
        action: "click",
        ref: "@e1",
        snapshotId: result.snapshotId!,
      }),
    ).rejects.toThrow("BOT_COMPUTER_STALE_SNAPSHOT");
  });
  it.each([
    { serverId: "other" },
    { dotId: "other" },
    { workspaceId: "other" },
    { agentId: "other" },
  ])("rejects cross-target actions %j", async (change) => {
    const f = fixture();
    await f.grant();
    await expect(
      f.service.action(f.agent, { ...target, ...change }, { action: "snapshot" }),
    ).rejects.toThrow("BOT_COMPUTER_DENIED");
  });
  it("revocation retains deny record and rejects stale grant edits", async () => {
    const f = fixture();
    await f.grant();
    await f.snapshot();
    await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 1 });
    expect(f.state().grants[0]).toMatchObject({ revision: 2, enabled: false });
    expect(
      f
        .state()
        .journal.filter((item) => item.actor === "owner")
        .map((item) => item.action),
    ).toEqual(["grant", "revoke"]);
    await expect(f.snapshot()).rejects.toThrow("BOT_COMPUTER_DENIED");
    await expect(f.grant()).rejects.toThrow("BOT_COMPUTER_CONFLICT");
  });
  it("status disables an obsolete binding while retaining its exact edit revision", async () => {
    const f = fixture();
    await f.grant();
    f.rebind();
    const result = await f.service.request(f.owner, { ...target, action: "status" });
    expect(result.grant).toMatchObject({ enabled: false, revision: 1 });
    await f.service.request(f.owner, {
      ...target,
      action: "grant",
      browserId,
      expectedRevision: 1,
    });
    expect(f.state().grants[0]).toMatchObject({ enabled: true, bindingRevision: 2, revision: 2 });
  });
  it("does not deliver a native result after grant revocation during work", async () => {
    const f = fixture();
    await f.grant();
    let once = true;
    f.intercept(async () => {
      if (once) {
        once = false;
        await f.service.request(f.owner, { ...target, action: "revoke", expectedRevision: 1 });
      }
    });
    await expect(f.snapshot()).rejects.toThrow("BOT_COMPUTER_CANCELLED");
  });
  it("pause interrupts automation without altering grants or native viewer authority", async () => {
    const f = fixture();
    await f.grant();
    f.pause();
    await expect(f.snapshot()).rejects.toThrow("BOT_COMPUTER_PAUSED");
    expect(f.state().grants[0].enabled).toBe(true);
    expect(f.state().journal.at(-1)?.status).toBe("interrupted");
  });
  it("authority revoked during native reads prevents delivery", async () => {
    const f = fixture();
    await f.grant();
    f.intercept(async () => {
      f.authorize(false);
    });
    await expect(f.snapshot()).rejects.toThrow("BOT_COMPUTER_DENIED");
  });
  it("bounds the redacted journal and keeps canonical status monotonic", async () => {
    const f = fixture();
    for (let index = 0; index < 203; index++)
      await f.service.observeCanonicalAction(f.agent, target, {
        callId: `call-${index}`,
        action: "shell",
        status: "succeeded",
        at: index,
      });
    expect(f.state().journal).toHaveLength(200);
    await f.service.observeCanonicalAction(f.agent, target, {
      callId: "call-202",
      action: "shell",
      status: "working",
      at: 999,
    });
    expect(f.state().journal.at(-1)?.status).toBe("succeeded");
  });
});
describe("raw browser tool bypass fence", () => {
  it("preserves native view listing/focus while blocking focus-based browser navigation", async () => {
    const broker = {
      execute: vi.fn(async () => ({
        requestId: "view",
        ok: false as const,
        error: { code: "browser_no_host" as const, message: "none", retryable: true },
      })),
    };
    const guard = createBotsComputerBrowserGuard(broker, async () => true);
    await guard.execute({
      agentId: "bot-agent",
      command: { command: "list_view_targets", args: {} },
    });
    await guard.execute({
      agentId: "bot-agent",
      command: { command: "focus_view", args: { targetId: "view" } },
    });
    expect(broker.execute).toHaveBeenCalledTimes(2);
    expect(
      await guard.execute({
        agentId: "bot-agent",
        command: {
          command: "focus_view",
          args: { targetId: "view", url: "https://example.test/" },
        },
      }),
    ).toMatchObject({ ok: false, error: { code: "browser_denied" } });
    expect(broker.execute).toHaveBeenCalledTimes(2);
  });
  it("blocks every enrolled Bot agent whether its automation grant is absent, enabled or revoked", async () => {
    const broker = { execute: vi.fn() };
    const guard = createBotsComputerBrowserGuard(broker, async (id) => id === "bot-agent");
    for (const _grant of [null, true, false]) {
      const result = await guard.execute({
        agentId: "bot-agent",
        command: { command: "list_tabs", args: {} },
      });
      expect(result).toMatchObject({ ok: false, error: { code: "browser_denied" } });
    }
    expect(broker.execute).not.toHaveBeenCalled();
  });
  it("leaves ordinary agents on the existing browser owner", async () => {
    const broker = {
      execute: vi.fn(async () => ({
        requestId: "ok",
        ok: false as const,
        error: { code: "browser_no_host" as const, message: "none", retryable: true },
      })),
    };
    await createBotsComputerBrowserGuard(broker, async () => false).execute({
      agentId: "ordinary",
      command: { command: "list_tabs", args: {} },
    });
    expect(broker.execute).toHaveBeenCalledOnce();
  });
  it("fails closed when membership cannot be read", async () => {
    const broker = { execute: vi.fn() };
    expect(
      await createBotsComputerBrowserGuard(broker, async () => {
        throw Error("store");
      }).execute({ agentId: "agent", command: { command: "list_tabs", args: {} } }),
    ).toMatchObject({ ok: false, error: { code: "browser_denied" } });
    expect(broker.execute).not.toHaveBeenCalled();
  });
});

describe("with Amble permissions off", () => {
  it("still asks before a Bot clicks Place order, and nothing else", async () => {
    setAmbleGatesOff(async () => true);
    try {
      const preview = vi.fn(async () => ({
        approved: false as const,
        approvalId: "card",
        expiresAt: 2000,
        answers: ["once" as const],
      }));
      let payments = true;
      const test = fixture({
        asksPayments: () => payments,
        policy: {
          get: async () => basicComputerPolicy([]),
          preview,
          refuse: async () => ({ approvalId: "site", expiresAt: 2000 }),
          waived: () => false,
        },
      });
      await test.grant();
      const press = async (page: string) => {
        test.setPage(page);
        const { snapshotId } = await test.snapshot();
        return test.service.action(test.agent, target, {
          action: "click",
          ref: "@e1",
          snapshotId: snapshotId!,
        });
      };
      for (const label of ["Send", "Track order", "View plan", "Order history"])
        await press(`- button "${label}" [ref=@e1]`);
      expect(preview).not.toHaveBeenCalled();
      for (const label of ["Place order", "Pay now", "Submit order", "Send payment"])
        await expect(press(`- button "${label}" [ref=@e1]`)).rejects.toMatchObject({
          code: "BOT_COMPUTER_APPROVAL_REQUIRED",
        });
      expect(preview).toHaveBeenCalledWith(expect.objectContaining({ kind: "pay" }));
      payments = false;
      await press('- button "Place order" [ref=@e1]');
    } finally {
      setAmbleGatesOff(null);
    }
  });
});
