// Stop covers the agents the stopped agent started, and an answer allows only the application the
// card names.
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { ComputerUseError } from "./errors.js";
import type { OcuTransport } from "./ocu-transport.js";
import { ComputerUseService } from "./service.js";
import type { ComputerUseSettings } from "./settings.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function createHarness(parents: Record<string, string> = {}) {
  const settings: ComputerUseSettings = { enabled: true, appAllowlist: ["TextEdit", "Notes"] };
  const calls: string[] = [];
  const events: AppAccessEvent[] = [];
  let closed = 0;
  let held: ReturnType<typeof deferred<unknown>> | null = null;
  const parentOf = vi.fn(async (agentId: string) => parents[agentId] ?? null);
  const service = new ComputerUseService({
    readSettings: () => settings,
    saveSettings: (next) => Object.assign(settings, next),
    emitAccessEvent: (_agentId, event) => events.push(event),
    parentOf,
    logger: pino({ level: "silent" }),
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async (): Promise<OcuTransport> => ({
      async listToolNames() {
        return [];
      },
      async callTool(name) {
        calls.push(name);
        if (held) return held.promise;
        return { content: [{ type: "text", text: `${name} ok` }] };
      },
      async close() {
        closed += 1;
        held?.reject(new Error("helper closed"));
        held = null;
      },
    }),
  });
  const requested = () => events.filter((event) => event.type === "requested");
  return {
    service,
    parents,
    parentOf,
    calls,
    requested,
    closed: () => closed,
    hold() {
      held = deferred<unknown>();
    },
    click: (agentId: string, app = "TextEdit") => service.call(agentId, "desktop_click", { app }),
    answer(allow: boolean) {
      const request = requested().at(-1);
      if (!request) throw new Error("nothing was asked");
      return service.accessRequests.respond({
        agentId: request.agentId,
        requestId: request.requestId,
        allow,
        owner: true,
      });
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

async function codeOf(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (error) {
    if (error instanceof ComputerUseError) return error.code;
    throw error;
  }
  return "allowed";
}

/** The action must wait for the person; saying no ends it. */
async function expectAsked(harness: Harness, agentId: string, app = "TextEdit") {
  const before = harness.requested().length;
  const calls = harness.calls.length;
  const next = codeOf(harness.click(agentId, app));
  await vi.waitFor(() => expect(harness.requested()).toHaveLength(before + 1), { timeout: 500 });
  expect(harness.requested().at(-1)).toMatchObject({ agentId, app, resume: true });
  expect(harness.calls).toHaveLength(calls);
  harness.answer(false);
  await expect(next).resolves.toBe("COMPUTER_USE_STOPPED");
}

describe("Stop and the agents an agent started", () => {
  it("asks before a new subagent, and its subagent, use an allowed application", async () => {
    const harness = createHarness({ child: "parent", grandchild: "child" });
    await harness.click("parent");
    await harness.service.stopControl("parent");

    await expectAsked(harness, "child");
    await expectAsked(harness, "grandchild");
  });

  it("ends what a running subagent is doing and its helper session", async () => {
    const harness = createHarness({ child: "parent" });
    await harness.click("parent");
    harness.hold();
    const running = codeOf(harness.click("child"));
    await vi.waitFor(() => expect(harness.calls).toHaveLength(2));
    await harness.service.stopControl("parent");

    await expect(running).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.closed()).toBe(2);
    expect(harness.service.controlling("child")).toBeNull();
  });

  it("stops subagents even when the stopped agent never acted itself", async () => {
    const harness = createHarness({ child: "parent" });
    await harness.click("child");
    await expect(harness.service.stopControl("parent")).resolves.toBe(true);

    await expectAsked(harness, "child");
  });

  it("is not lifted by detaching the subagent afterwards", async () => {
    const harness = createHarness({ child: "parent" });
    await harness.click("child");
    await harness.click("parent");
    await harness.service.stopControl("parent");
    delete harness.parents.child;

    await expectAsked(harness, "child");
  });

  it("withdraws a subagent's waiting ask when the agent above it is stopped", async () => {
    const harness = createHarness({ child: "parent" });
    await harness.click("child");
    await harness.service.stopControl("child");
    const waiting = codeOf(harness.click("child"));
    await vi.waitFor(() => expect(harness.requested()).toHaveLength(1));
    await harness.service.stopControl("parent");

    await expect(waiting).resolves.toBe("COMPUTER_USE_STOPPED");
  });

  it("lets a subagent continue without lifting the Stop on the agent above it", async () => {
    const harness = createHarness({ child: "parent" });
    await harness.click("parent");
    await harness.service.stopControl("parent");
    const next = codeOf(harness.click("child"));
    await vi.waitFor(() => expect(harness.requested()).toHaveLength(1));
    harness.answer(true);
    await expect(next).resolves.toBe("allowed");

    await expectAsked(harness, "parent");
  });

  it("leaves the agent above a stopped subagent, and its other subagents, alone", async () => {
    const harness = createHarness({ child: "parent", sibling: "parent" });
    await harness.click("parent");
    await harness.click("child");
    await harness.service.stopControl("child");

    await expect(codeOf(harness.click("parent"))).resolves.toBe("allowed");
    await expect(codeOf(harness.click("sibling"))).resolves.toBe("allowed");
    expect(harness.requested()).toHaveLength(0);
  });

  it("refuses the action when it cannot tell who started the agent", async () => {
    const harness = createHarness();
    harness.parentOf.mockRejectedValue(new Error("storage unavailable"));

    await expect(harness.click("agent")).rejects.toThrow("storage unavailable");
    expect(harness.calls).toEqual([]);
  });

  it("ends a walk up a parent chain that loops", async () => {
    const harness = createHarness({ a: "b", b: "a" });
    await expect(codeOf(harness.click("a"))).resolves.toBe("allowed");
  });
});

describe("continuing after Stop", () => {
  it("allows only the application the card named", async () => {
    const harness = createHarness();
    await harness.click("agent", "TextEdit");
    await harness.click("agent", "Notes");
    await harness.service.stopControl("agent");
    const next = codeOf(harness.click("agent", "TextEdit"));
    await vi.waitFor(() => expect(harness.requested()).toHaveLength(1));
    harness.answer(true);
    await expect(next).resolves.toBe("allowed");

    await expectAsked(harness, "agent", "Notes");
    await expect(codeOf(harness.click("agent", "textedit "))).resolves.toBe("allowed");
  });

  it("asks again for an application allowed before a newer Stop", async () => {
    const harness = createHarness();
    await harness.click("agent");
    await harness.service.stopControl("agent");
    const next = codeOf(harness.click("agent"));
    await vi.waitFor(() => expect(harness.requested()).toHaveLength(1));
    harness.answer(true);
    await next;
    await harness.service.stopControl("agent");

    await expectAsked(harness, "agent");
  });
});
