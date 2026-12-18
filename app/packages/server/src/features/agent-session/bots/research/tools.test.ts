import { expect, it, vi } from "vitest";
import { BotsKnowledgeError } from "../knowledge/contracts.js";
import { registerBotsResearchToolsInScope, type BotsResearchToolPort } from "./index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

function setup() {
  let allowed = true;
  let bindingRevision = 1;
  const resolveAccess = vi.fn(async () =>
    allowed
      ? {
          ownerId: "owner",
          actor: "agent" as const,
          agentId: "agent",
          authorize: async () => allowed,
        }
      : null,
  );
  const execute = vi.fn(async (_access: unknown, _request: { action: string }) => ({
    type: "snapshot",
    snapshot: {
      binding: {
        dotId: "dot",
        revision: bindingRevision,
        pageBindingRevision: 1,
        policy: { research: allowed },
      },
    },
  }));
  const readPage = vi.fn(async (url: string) => ({
    requestedUrl: url,
    url,
    title: "Source",
    text: "Evidence",
    capturedAt: 1,
    limitations: [],
  }));
  const port = {
    knowledge: { resolveAccess, service: { execute } },
    readPage,
  } as unknown as BotsResearchToolPort;
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsResearchToolsInScope({ callerAgentId: "agent" }, port, (name, _config, handler) =>
    tools.set(name, handler),
  );
  return {
    port,
    tools,
    readPage,
    execute,
    resolveAccess,
    deny: () => {
      allowed = false;
    },
    rebind: () => {
      bindingRevision++;
    },
    run: (input: unknown) => tools.get("read_bot_public_sources")!(input, {}),
  };
}

it("registers only on the canonical agent gateway, preserving voice-only exclusions", () => {
  const { port } = setup();
  const register = vi.fn();
  registerBotsResearchToolsInScope({}, port, register);
  registerBotsResearchToolsInScope({ callerAgentId: "agent", voiceOnly: true }, port, register);
  expect(register).not.toHaveBeenCalled();
});
it("checks current authority before parsing or reading", async () => {
  const fixture = setup();
  fixture.deny();
  expect(await fixture.run({ urls: ["https://example.org/"] })).toMatchObject({
    isError: true,
    structuredContent: { code: "BOT_RESEARCH_DENIED" },
  });
  expect(fixture.readPage).not.toHaveBeenCalled();
});
it("bounds the URL list before any outgoing request", async () => {
  const fixture = setup();
  expect(await fixture.run({ urls: Array(6).fill("https://example.org/") })).toMatchObject({
    isError: true,
    structuredContent: { code: "BOT_RESEARCH_INVALID" },
  });
  expect(fixture.readPage).not.toHaveBeenCalled();
});
it("deduplicates returned sources and never claims a brief or record was saved", async () => {
  const fixture = setup();
  const result = await fixture.run({ urls: ["https://example.org/", "https://example.org/"] });
  expect(result.structuredContent).toMatchObject({
    outcome: "complete",
    sources: [{ title: "Source" }],
    failures: [],
  });
  expect((result.structuredContent as { sources: unknown[] }).sources).toHaveLength(1);
  expect(fixture.execute.mock.calls.every(([, request]) => request.action === "snapshot")).toBe(
    true,
  );
});
it("does not return captured evidence after binding replacement or revocation", async () => {
  for (const replace of [false, true]) {
    const fixture = setup();
    fixture.readPage.mockImplementation(async (url) => {
      if (replace) fixture.rebind();
      else fixture.deny();
      return {
        requestedUrl: url,
        url,
        title: "Private after revoke",
        text: "must not escape",
        capturedAt: 1,
        limitations: [],
      };
    });
    const result = await fixture.run({ urls: ["https://example.org/"] });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { code: "BOT_RESEARCH_DENIED" },
    });
    expect(JSON.stringify(result)).not.toContain("must not escape");
  }
});
it("reports bounded per-source failures honestly without provider/error content", async () => {
  const fixture = setup();
  fixture.readPage.mockRejectedValue(new Error("do not expose credentials or provider response"));
  const result = await fixture.run({ urls: ["https://example.org/"] });
  expect(result.structuredContent).toMatchObject({
    outcome: "failed",
    sources: [],
    failures: [{ sourceIndex: 0, code: "BOT_RESEARCH_UNAVAILABLE" }],
  });
  expect(JSON.stringify(result)).not.toContain("credentials");
});

it("reports a missing knowledge binding as a refusal, not an outage", async () => {
  const fixture = setup();
  fixture.execute.mockRejectedValue(new BotsKnowledgeError("BOT_KNOWLEDGE_DENIED"));
  const result = await fixture.run({ urls: ["https://example.org/"] });
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { code: "BOT_RESEARCH_DENIED" },
  });
  expect(JSON.stringify(result)).toContain("Link Space");
  expect(fixture.readPage).not.toHaveBeenCalled();
});
