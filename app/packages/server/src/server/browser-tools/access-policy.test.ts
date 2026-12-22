import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  BrowserAccessStore,
  decideBrowserAccess,
  type BrowserAccessPolicy,
} from "./access-policy.js";
import { BrowserToolsBroker } from "./broker.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const LISTED_AGENT: BrowserAccessPolicy = {
  mode: "listed",
  grants: [
    { kind: "agent", id: "agent-1" },
    { kind: "workspace", id: "ws-1" },
  ],
};

describe("decideBrowserAccess", () => {
  test("mode all keeps the old behaviour: every agent is allowed", () => {
    expect(decideBrowserAccess({ mode: "all", grants: [] }, { agentId: "anyone" }).allowed).toBe(
      true,
    );
    expect(decideBrowserAccess({ mode: "all", grants: [] }, {}).allowed).toBe(true);
  });

  test("mode listed allows only a listed agent or a listed workspace", () => {
    expect(decideBrowserAccess(LISTED_AGENT, { agentId: "agent-1" }).allowed).toBe(true);
    expect(decideBrowserAccess(LISTED_AGENT, { agentId: "x", workspaceId: "ws-1" }).allowed).toBe(
      true,
    );
    expect(decideBrowserAccess(LISTED_AGENT, { agentId: "x", workspaceId: "ws-2" }).allowed).toBe(
      false,
    );
    expect(decideBrowserAccess(LISTED_AGENT, {}).allowed).toBe(false);
  });

  test("an agent another agent created has no access of its own", () => {
    // The child is a different agent id in the same-named nothing: only its own id or workspace counts.
    const decision = decideBrowserAccess(LISTED_AGENT, { agentId: "agent-1-child" });
    expect(decision.allowed).toBe(false);
  });

  test("an agent id is never matched as a workspace id or the reverse", () => {
    expect(decideBrowserAccess(LISTED_AGENT, { agentId: "ws-1" }).allowed).toBe(false);
    expect(decideBrowserAccess(LISTED_AGENT, { workspaceId: "agent-1" }).allowed).toBe(false);
  });
});

describe("BrowserAccessStore", () => {
  const directories: string[] = [];
  afterEach(async () => {
    await Promise.all(directories.splice(0).map((dir) => removeTempDir(dir)));
  });
  async function create(now?: () => number) {
    const dir = await createTempDir("amble-browser-access-", { cleanup: "manual" });
    directories.push(dir);
    return { dir, store: new BrowserAccessStore(dir, now) };
  }
  const audit = async (dir: string) =>
    (await readFile(path.join(dir, "browser-access-audit.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);

  test("starts as mode all, so an upgrade changes nothing", async () => {
    const { store } = await create();
    await store.load();
    expect(store.get()).toEqual({ mode: "all", grants: [] });
  });

  test("persists a policy across a restart and audits the change without ids", async () => {
    const { dir, store } = await create();
    await store.load();
    await store.set(LISTED_AGENT);
    const reopened = new BrowserAccessStore(dir);
    await reopened.load();
    expect(reopened.get()).toEqual(LISTED_AGENT);
    const lines = await audit(dir);
    expect(lines).toEqual([
      expect.objectContaining({ event: "policy-changed", mode: "listed", grants: 2 }),
    ]);
    expect(JSON.stringify(lines)).not.toContain("agent-1");
  });

  test("deduplicates grants and rejects malformed ones", async () => {
    const { store } = await create();
    await store.load();
    const saved = await store.set({
      mode: "listed",
      grants: [
        { kind: "agent", id: "a" },
        { kind: "agent", id: "a" },
      ],
    });
    expect(saved.grants).toHaveLength(1);
    await expect(
      store.set({ mode: "listed", grants: [{ kind: "agent", id: "  " }] }),
    ).rejects.toThrow();
  });

  test("an unreadable policy file fails closed and says so in the audit", async () => {
    const { dir, store } = await create();
    await writeFile(path.join(dir, "browser-access.json"), "{not json");
    await store.load();
    expect(store.get()).toEqual({ mode: "listed", grants: [] });
    expect(store.decide({ agentId: "agent-1" }, "snapshot").allowed).toBe(false);
    await store.flush();
    expect((await audit(dir))[0]).toMatchObject({ event: "policy-unreadable" });
  });

  test("a refusal is audited once per caller and command per minute, with ids and no page data", async () => {
    let clock = 1_000_000;
    const { dir, store } = await create(() => clock);
    await store.load();
    await store.set(LISTED_AGENT);
    const caller = { agentId: "intruder", workspaceId: "ws-9" };
    for (let attempt = 0; attempt < 5; attempt += 1) store.decide(caller, "click");
    store.decide(caller, "snapshot");
    clock += 61_000;
    store.decide(caller, "click");
    await store.flush();
    const denials = (await audit(dir)).filter((line) => line.event === "denied");
    expect(denials).toHaveLength(3);
    expect(denials[0]).toMatchObject({
      agentId: "intruder",
      workspaceId: "ws-9",
      command: "click",
    });
    expect(Object.keys(denials[0] ?? {}).sort()).toEqual([
      "agentId",
      "at",
      "command",
      "event",
      "workspaceId",
    ]);
  });
});

describe("broker enforcement", () => {
  function brokerWith(policy: BrowserAccessPolicy) {
    const received: string[] = [];
    const broker = new BrowserToolsBroker({
      authorizeAgentTool: (caller) => decideBrowserAccess(policy, caller),
    });
    broker.registerClient({
      id: "host",
      hostKind: "test-host",
      supportedCommands: ["list_tabs"],
      sendBrowserAutomationRequest(request) {
        received.push(request.command.command);
        broker.receiveResponse(
          {
            type: "browser.automation.execute.response",
            payload: {
              requestId: request.requestId,
              ok: true,
              result: { command: "list_tabs", tabs: [] },
            },
          },
          ["host"],
        );
      },
    });
    return { broker, received };
  }

  test("a refused agent tool call never reaches a host and learns nothing about tabs", async () => {
    const { broker, received } = brokerWith(LISTED_AGENT);
    const payload = await broker.execute({
      source: "agent-tool",
      agentId: "intruder",
      command: { command: "list_tabs", args: {} },
    });
    expect(payload.ok).toBe(false);
    if (!payload.ok) expect(payload.error.code).toBe("browser_denied");
    expect(received).toEqual([]);
  });

  test("a listed agent is served", async () => {
    const { broker, received } = brokerWith(LISTED_AGENT);
    const payload = await broker.execute({
      source: "agent-tool",
      agentId: "agent-1",
      command: { command: "list_tabs", args: {} },
    });
    expect(payload.ok).toBe(true);
    expect(received).toEqual(["list_tabs"]);
  });

  test("the owner's own features are not agent tool calls and are not blocked by the list", async () => {
    const { broker, received } = brokerWith({ mode: "listed", grants: [] });
    const payload = await broker.execute({
      agentId: "a-bot",
      command: { command: "list_tabs", args: {} },
    });
    expect(payload.ok).toBe(true);
    expect(received).toEqual(["list_tabs"]);
  });

  test("the refusal shows up in the redacted diagnostics as an outcome code only", async () => {
    const { broker } = brokerWith({ mode: "listed", grants: [] });
    await broker.execute({
      source: "agent-tool",
      agentId: "x",
      command: { command: "list_tabs", args: {} },
    });
    expect(broker.getDiagnostics().counts["list_tabs:browser_denied"]).toBe(1);
  });
});
