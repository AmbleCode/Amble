import { expect, it } from "vitest";
import { SessionOutboundMessageSchema } from "@getpaseo/protocol/messages";
import { MockLoadTestAgentClient } from "../../../server/agent/providers/mock-load-test-agent.js";
import { createFixtureCatalog } from "./catalog.js";
import { fixtureRequestAllowed, projectFixtureFrame } from "./policy.js";

async function fixture() {
  const source = await new MockLoadTestAgentClient().fetchCatalog({
    scope: "global",
    force: false,
  });
  return { source, catalog: createFixtureCatalog(source) };
}
it("uses the built-in Mock models and exposes Mock Slow as an unavailable diagnostic", async () => {
  const { source, catalog } = await fixture();
  const reply = catalog.reply({ type: "get_providers_snapshot_request", requestId: "catalog" });
  const parsed = SessionOutboundMessageSchema.parse(reply);
  expect(parsed.type).toBe("get_providers_snapshot_response");
  if (parsed.type !== "get_providers_snapshot_response") throw new Error("Wrong reply");
  expect(parsed.payload.entries.map((row) => row.provider)).toEqual(["mock", "mock-slow"]);
  expect(parsed.payload.entries[0]?.models).toEqual(
    source.models.filter((row) => row.isSelectable !== false),
  );
  expect(parsed.payload.entries[1]).toMatchObject({
    status: "unavailable",
    enabled: false,
    models: [],
  });
  expect([...catalog.modelIds]).toContain("bursty-stream");
  expect([...catalog.modelIds]).not.toContain("e2e-fast-stream");
});
it("answers existing catalog RPCs and refuses real-provider discovery/refresh", async () => {
  const { catalog } = await fixture();
  for (const type of [
    "list_provider_models_request",
    "list_provider_modes_request",
    "get_provider_availability_request",
  ]) {
    const reply = catalog.reply({ type, provider: "mock", requestId: type });
    expect(SessionOutboundMessageSchema.safeParse(reply).success).toBe(true);
    expect(catalog.reply({ type, provider: "codex", requestId: type })?.type).toBe("rpc_error");
  }
  expect(
    catalog.reply({
      type: "refresh_providers_snapshot_request",
      providers: ["mock", "codex"],
      requestId: "refresh",
    })?.type,
  ).toBe("rpc_error");
  expect(catalog.reply({ type: "get_daemon_config_request", requestId: "host" })).toBeNull();
});
it("permits model changes only for built-in selectable Mock models and existing fixture agents", async () => {
  const { catalog } = await fixture();
  const agentId = "7e11b000-0000-4000-8000-000000000001";
  expect(
    fixtureRequestAllowed(
      { type: "set_agent_model_request", agentId, modelId: "bursty-stream" },
      catalog.modelIds,
    ),
  ).toBe(true);
  expect(
    fixtureRequestAllowed(
      {
        type: "agent.config.apply.request",
        agentId,
        config: { providerId: "mock", modelId: "one-minute-stream" },
      },
      catalog.modelIds,
    ),
  ).toBe(true);
  for (const input of [
    { type: "set_agent_model_request", agentId, modelId: "real-model" },
    { type: "set_agent_model_request", agentId, modelId: "e2e-fast-stream" },
    { type: "set_agent_model_request", agentId: "outside", modelId: "bursty-stream" },
    {
      type: "agent.config.apply.request",
      agentId,
      config: { providerId: "codex", modelId: "bursty-stream" },
    },
    {
      type: "agent.config.apply.request",
      agentId,
      config: { providerId: "mock-slow", modelId: "bursty-stream" },
    },
    {
      type: "agent.config.apply.request",
      agentId,
      config: { providerId: "mock", modelId: "bursty-stream", featureValues: { command: "NO" } },
    },
  ])
    expect(fixtureRequestAllowed(input, catalog.modelIds)).toBe(false);
});

// The sample connection holds daemon.read, so its own gate is what keeps host settings from it.
it("neither accepts a host settings request nor forwards host settings", () => {
  for (const type of ["get_daemon_config_request", "set_daemon_config_request"])
    expect(fixtureRequestAllowed({ type, requestId: "host" }), type).toBe(false);
  for (const message of [
    { type: "get_daemon_config_response", payload: { requestId: "host", config: {} } },
    { type: "set_daemon_config_response", payload: { requestId: "host", config: {} } },
    { type: "status", payload: { status: "daemon_config_changed", config: {} } },
  ])
    expect(projectFixtureFrame({ type: "session", message }), message.type).toBeNull();
});
