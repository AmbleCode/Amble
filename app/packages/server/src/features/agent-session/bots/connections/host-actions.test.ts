import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BotConnectionAction, BotConnectionTarget } from "@getpaseo/protocol/bot-connections";
import {
  BotsConnectionsService,
  withBotsHostActions,
  type BotsConnectionsAccess,
  type BotsConnectionsPorts,
} from "./index.js";
import { BotsStandingAnswers } from "./standing.js";
import { registerBotsConnectionToolsInScope } from "./tools.js";
import type { BotsAutoReview } from "../auto-review/contracts.js";
import {
  createServiceActionConnections,
  GITHUB_ACTIONS_SERVER,
} from "../../../connections/service-connections/index.js";
import {
  removeIntegrationConnection,
  saveIntegrationConnection,
} from "../../../connections/integration-context/index.js";

const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
const TOKEN = "github_pat_HOST_ONLY_TOKEN";
const issue = { owner: "acme", repo: "widgets", title: "Broken", body: "It broke." };
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });

async function fixture(options: { connected?: boolean } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "bot-service-writes-"));
  if (options.connected !== false)
    saveIntegrationConnection({ paseoHome: home, provider: "github", token: TOKEN });
  const fetchImpl = vi.fn<typeof fetch>(async () =>
    reply(201, { number: 7, html_url: "https://github.com/acme/widgets/issues/7" }),
  );
  const review = vi.fn(async () => ({ verdict: "approve" as const, decisionId: "d" }));
  let state: unknown = null;
  let standingFile: unknown = null;
  const reservations = new Map<string, BotConnectionTarget>();
  const base: BotsConnectionsPorts = {
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value) => {
        state = structuredClone(value);
      },
      loadReservation: async (_owner, agentId) =>
        structuredClone(reservations.get(agentId) ?? null),
      reserve: async (_owner, value) => {
        reservations.set(value.agentId, structuredClone(value));
      },
    },
    registrySnapshot: () => ({ revision: "registry-1", servers: {} }),
    authorizeAgent: async (id) => id === target.agentId,
    getBinding: async () => ({ ...target, revision: 1, spaceIds: ["space"] }),
    nativeMcpSuppressed: () => true,
    cancelAgentRun: async () => {},
    standing: new BotsStandingAnswers({
      load: async () => structuredClone(standingFile),
      save: async (value) => {
        standingFile = structuredClone(value);
      },
    }),
    reviewer: { review, noteOwnerAnswer: async () => {} } as unknown as BotsAutoReview,
  };
  const service = new BotsConnectionsService(
    withBotsHostActions(base, createServiceActionConnections({ paseoHome: home, fetchImpl })),
  );
  cleanups.push(() => {
    service.dispose();
    rmSync(home, { recursive: true, force: true });
  });
  const owner: BotsConnectionsAccess = {
    ownerId: "owner",
    callerId: "local-owner",
    actor: "owner",
    authorize: async () => true,
  };
  const agent: BotsConnectionsAccess = {
    ownerId: "owner",
    callerId: "agent",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  const run = (request: Record<string, unknown>, access = owner) =>
    service.execute(access, { ...request, target });

  await service.reserveManagedAgent(
    { ...owner, actor: "owner", authorizePreparedWorkspace: async () => true },
    target,
  );
  await service.enrollManagedAgent(owner, {
    ...target,
    pageBindingRevision: 1,
    connectedApps: true,
  });
  await run({ action: "set_global", expectedRevision: 0, enabled: true });

  async function enable() {
    await run({
      action: "refresh_catalog",
      serverName: GITHUB_ACTIONS_SERVER,
      expectedRevision: 0,
    });
    await run({
      action: "set_server",
      serverName: GITHUB_ACTIONS_SERVER,
      expectedRevision: 1,
      enabled: true,
    });
  }
  async function catalog(access = agent) {
    const result = await run({ action: "read_catalog", serverName: GITHUB_ACTIONS_SERVER }, access);
    if (result.type !== "catalog") throw new Error("not catalog");
    return result.catalog;
  }
  async function prepare(toolName = "create_issue", args: Record<string, unknown> = issue) {
    const current = await catalog();
    const result = await run(
      {
        action: "prepare_action",
        serverName: GITHUB_ACTIONS_SERVER,
        toolName,
        expectedCatalogRevision: current.revision,
        expectedConfigRevision: current.configRevision,
        arguments: args,
      },
      agent,
    );
    if (result.type !== "action") throw new Error("not action");
    return result.action;
  }
  const decide = (action: BotConnectionAction, extra: Record<string, unknown> = {}) =>
    run({
      action: "decide_action",
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
      ...extra,
    });
  const runAsAgent = (action: BotConnectionAction) =>
    run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, agent);
  return {
    home,
    service,
    agent,
    run,
    fetchImpl,
    review,
    enable,
    catalog,
    prepare,
    decide,
    runAsAgent,
  };
}

const outcome = (result: Awaited<ReturnType<Awaited<ReturnType<typeof fixture>>["decide"]>>) => {
  if (result.type !== "action") throw new Error("not action");
  return result.action;
};

describe("signed-in service writes (ADR-0439)", () => {
  it("offers no GitHub connection without a saved token", async () => {
    const f = await fixture({ connected: false });
    const snapshot = await f.run({ action: "snapshot" });
    expect(snapshot.type === "snapshot" && snapshot.snapshot.servers).toEqual([]);
  });

  it("holds every write for the Owner and Ask first cannot be switched off", async () => {
    const f = await fixture();
    await f.enable();
    const current = await f.catalog();
    expect(current.tools.map((tool) => [tool.name, tool.requiresApproval])).toEqual([
      ["create_issue", true],
      ["add_issue_comment", true],
    ]);
    await f.run({
      action: "set_tool",
      serverName: GITHUB_ACTIONS_SERVER,
      toolName: "create_issue",
      expectedRevision: current.revision,
      enabled: true,
      requiresApproval: false,
    });
    expect((await f.catalog()).tools[0]!.requiresApproval).toBe(true);
    expect(await f.prepare()).toMatchObject({ status: "pending", requiresApproval: true });
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses to run without approval, whatever the reviewer would say", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare();
    await expect(f.runAsAgent(action)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    expect(f.review).not.toHaveBeenCalled();
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("gives the agent no way to approve its own write", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare();
    await expect(
      f.run(
        {
          action: "decide_action",
          actionId: action.id,
          expectedDigest: action.digest,
          decision: "approve",
        },
        f.agent,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    const names: string[] = [];
    registerBotsConnectionToolsInScope(
      { callerAgentId: "agent" },
      { service: f.service, resolveAccess: async () => f.agent },
      (name) => names.push(name),
    );
    expect(names.filter((name) => /approve|decide/.test(name))).toEqual([]);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("sends exactly the approved call, once", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare();
    const read = await f.run({ action: "read_action", actionId: action.id });
    expect(read.type === "action" && read.action.answers).toEqual(["once"]);
    const done = outcome(await f.decide(action));
    expect(done).toMatchObject({ status: "result", result: { isError: false } });
    expect(done.result!.text).toContain("https://github.com/acme/widgets/issues/7");
    expect(f.fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = f.fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.github.com/repos/acme/widgets/issues");
    expect(init).toMatchObject({ method: "POST", redirect: "manual" });
    expect(new Headers(init!.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(init!.body))).toEqual({ title: "Broken", body: "It broke." });
    expect(JSON.stringify(done)).not.toContain(TOKEN);
    await f.decide(action);
    await f.runAsAgent(action);
    expect(f.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("comments on an issue or pull request after approval", async () => {
    const f = await fixture();
    await f.enable();
    await f.decide(
      await f.prepare("add_issue_comment", {
        owner: "acme",
        repo: "widgets",
        issue_number: 3,
        body: "Fixed.",
      }),
    );
    expect(f.fetchImpl.mock.calls[0]![0]).toBe(
      "https://api.github.com/repos/acme/widgets/issues/3/comments",
    );
  });

  it("keeps no standing answer", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare("add_issue_comment", {
      owner: "acme",
      repo: "widgets",
      issue_number: 3,
      body: "Fixed.",
    });
    for (const answer of ["conversation", "always"])
      await expect(f.decide(action, { answer })).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("sends nothing when the Owner declines", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare();
    await f.decide(action, { decision: "decline" });
    expect(outcome(await f.runAsAgent(action)).status).toBe("declined");
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("does not send an approval made for a token that was replaced or removed", async () => {
    const f = await fixture();
    await f.enable();
    const action = await f.prepare();
    saveIntegrationConnection({
      paseoHome: f.home,
      provider: "github",
      token: "github_pat_ANOTHER_ACCOUNT",
    });
    await expect(f.decide(action)).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    removeIntegrationConnection({ paseoHome: f.home, provider: "github" });
    await expect(f.decide(action)).rejects.toThrow("BOT_CONNECTIONS_UNAVAILABLE");
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a read-only token as a refused write and leaves the sign-in in place", async () => {
    const f = await fixture();
    await f.enable();
    f.fetchImpl.mockResolvedValueOnce(reply(403, { message: "provider detail" }));
    const done = outcome(await f.decide(await f.prepare()));
    expect(done).toMatchObject({ status: "result", result: { isError: true } });
    expect(done.result!.text).toContain("Nothing was written.");
    expect(done.result!.text).not.toContain("provider detail");
    const snapshot = await f.run({ action: "snapshot" });
    expect(snapshot.type === "snapshot" && snapshot.snapshot.servers[0]!.name).toBe(
      GITHUB_ACTIONS_SERVER,
    );
  });

  it("never replays a write whose outcome is unknown", async () => {
    const f = await fixture();
    await f.enable();
    f.fetchImpl.mockResolvedValueOnce(reply(502));
    const action = await f.prepare();
    expect(outcome(await f.decide(action)).status).toBe("unknown");
    expect(outcome(await f.runAsAgent(action)).status).toBe("unknown");
    expect(f.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for a repository name that would change the path", async () => {
    const f = await fixture();
    await f.enable();
    const done = outcome(await f.decide(await f.prepare("create_issue", { ...issue, repo: ".." })));
    expect(done.result).toMatchObject({ isError: true });
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
});
