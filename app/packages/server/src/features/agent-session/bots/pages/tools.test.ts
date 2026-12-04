import { describe, expect, it, vi } from "vitest";
import { registerBotsPageToolsInScope, BotsPagesService, type BotsPagesAccess } from "./index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

async function fixture() {
  const stores = new Map<string, unknown>();
  const service = new BotsPagesService({
    persistence: {
      load: async (key) => structuredClone(stores.get(key) ?? null),
      save: async (key, state) => {
        stores.set(key, structuredClone(state));
      },
    },
  });
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async (id) => id === "agent",
  };
  await service.execute(owner, {
    action: "link_space",
    spaceId: "space",
    name: "S",
    description: "",
  });
  await service.execute(owner, {
    action: "bind_agent",
    agentId: "agent",
    dotId: "dot",
    spaceIds: ["space"],
    defaultSpaceId: "space",
    mode: "write",
    expectedRevision: 0,
  });
  const agent: BotsPagesAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  const port = { service, resolveAccess: vi.fn(async () => agent) };
  const tools = new Map<string, PaseoToolDefinition>();
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => {
    tools.set(name, { ...config, name, handler });
  };
  const call = (name: string, input: unknown) => tools.get(name)!.handler(input, {});
  return { service, owner, agent, port, tools, register, call };
}

describe("Music page tools in the existing Amble catalog", () => {
  it("registers only canonical agent scope, with no owner approval/grant/export tool", async () => {
    const f = await fixture();
    registerBotsPageToolsInScope({}, f.port, f.register);
    registerBotsPageToolsInScope({ callerAgentId: "agent", voiceOnly: true }, f.port, f.register);
    registerBotsPageToolsInScope({ callerAgentId: "agent" }, undefined, f.register);
    expect(f.tools.size).toBe(0);
    registerBotsPageToolsInScope({ callerAgentId: "agent" }, f.port, f.register);
    expect([...f.tools.keys()]).toEqual([
      "list_authorized_spaces",
      "list_space_pages",
      "read_space_page",
      "create_space_page",
      "edit_space_page",
      "review_space_page",
      "get_space_page_review",
    ]);
  });

  it("uses current default and exact caller; returns truthful pending review and persisted receipt", async () => {
    const f = await fixture();
    registerBotsPageToolsInScope({ callerAgentId: "agent" }, f.port, f.register);
    const created = await f.call("create_space_page", {
      requestId: "create",
      title: "T",
      content: "Text",
    });
    expect(created.isError).not.toBe(true);
    const receipt = created.structuredContent as { type: string; receipt: { pageId: string } };
    const read = await f.call("read_space_page", { id: receipt.receipt.pageId });
    expect(read.structuredContent).toMatchObject({
      type: "page",
      page: { content: "Text", source: { agentId: "agent", dotId: "dot" } },
    });
    let finished = false;
    const pending = f
      .call("review_space_page", { requestId: "review", title: "Draft", content: "Proposed" })
      .then((value) => {
        finished = true;
        return value;
      });
    const review = await vi.waitFor(async () => {
      const result = await f.service.execute(f.owner, { action: "list_reviews", spaceId: "space" });
      if (result.type !== "reviews" || !result.reviews[0])
        throw new Error("Proposal not committed yet");
      return result.reviews[0];
    });
    expect(finished).toBe(false);
    await f.service.execute(f.owner, {
      action: "decide_review",
      reviewId: review.id,
      expectedDigest: review.digest,
      decision: "decline",
    });
    expect((await pending).structuredContent).toMatchObject({
      type: "review",
      review: { decision: "declined", pageId: null },
    });
    f.agent.agentId = "other";
    expect(await f.call("list_authorized_spaces", {})).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_PAGES_DENIED" },
    });
  });

  it("rejects forged principal fields and stale/revoked access through redacted diagnostics", async () => {
    const f = await fixture();
    registerBotsPageToolsInScope({ callerAgentId: "agent" }, f.port, f.register);
    expect(await f.call("list_authorized_spaces", { ownerId: "other" })).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_PAGES_INVALID" },
    });
    await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: [],
      defaultSpaceId: null,
      mode: "write",
      expectedRevision: 1,
    });
    expect(await f.call("read_space_page", { id: "guessed", spaceId: "space" })).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_PAGES_DENIED" },
    });
    f.agent.authorize = async () => {
      throw new Error("Credential and path must not leak");
    };
    const denied = await f.call("list_authorized_spaces", {});
    expect(denied).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_PAGES_UNAVAILABLE" },
    });
    expect(JSON.stringify(denied)).not.toContain("Credential");
  });

  it("recovers the actual terminal tool result after a same-specialist rebind without another review or save", async () => {
    const f = await fixture();
    registerBotsPageToolsInScope({ callerAgentId: "agent" }, f.port, f.register);
    const input = { requestId: "terminal", title: "Exact title", content: "Exact draft" };
    const pending = f.call("review_space_page", input);
    const review = await vi.waitFor(async () => {
      const result = await f.service.execute(f.owner, { action: "list_reviews", spaceId: "space" });
      if (result.type !== "reviews" || !result.reviews[0])
        throw new Error("Proposal not committed yet");
      return result.reviews[0];
    });
    await f.service.execute(f.owner, {
      action: "decide_review",
      reviewId: review.id,
      expectedDigest: review.digest,
      decision: "decline",
    });
    const original = await pending;
    await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: ["space"],
      defaultSpaceId: "space",
      mode: "write",
      expectedRevision: 1,
    });
    expect(await f.call("review_space_page", input)).toEqual(original);
    const reviews = await f.service.execute(f.owner, { action: "list_reviews", spaceId: "space" });
    expect(reviews.type === "reviews" && reviews.reviews).toHaveLength(1);
  });
});
