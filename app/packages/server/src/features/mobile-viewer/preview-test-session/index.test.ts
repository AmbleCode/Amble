import { describe, expect, it } from "vitest";
import { fixtureRequestAllowed, projectFixtureFrame } from "./index.js";
import { SendAgentMessageRequestSchema } from "@getpaseo/protocol/messages";

const agentId = "7e11b000-0000-4000-8000-000000000001";
describe("bounded fixture session", () => {
  it("allows only existing fixture reads and small text Mock sends", () => {
    expect(fixtureRequestAllowed({ type: "project.list.request" })).toBe(true);
    expect(
      fixtureRequestAllowed(
        SendAgentMessageRequestSchema.parse({
          type: "send_agent_message_request",
          requestId: "test",
          agentId,
          text: "Hello",
        }),
      ),
    ).toBe(true);
    for (const input of [
      { type: "send_agent_message_request", agentId: "unrelated", text: "Hello" },
      { type: "send_agent_message_request", agentId, text: "x".repeat(8193) },
      { type: "send_agent_message_request", agentId, text: "Hello", attachments: [{}] },
      { type: "send_agent_message_request", agentId, text: "Hello", sourceAgentId: "unrelated" },
      { type: "agent.timeline.set_subscription.request", agentIds: [agentId, "unrelated"] },
      ...[
        "agent.create.request",
        "workspace.script.start.request",
        "stream.desktop.open.request",
        "fs.file.write.request",
        "remote.models.complete.request",
        "schedule.list.request",
        "future.request",
        "git.tools.execute.request",
      ].map((type) => ({ type, agentId })),
    ])
      expect(fixtureRequestAllowed(input)).toBe(false);
  });
  it("drops binary/unlisted events and projects server metadata without account or route data", () => {
    const result = projectFixtureFrame({
      type: "session",
      message: {
        type: "status",
        payload: {
          status: "server_info",
          protocolVersion: 1,
          serverId: "sample",
          hostname: "private",
          version: "0.1.7",
          authenticatedLanOffer: { secret: "NO" },
          studioLocalPreview: { key: "NO" },
          features: { providerKeys: true },
          capabilities: { accounts: ["private"] },
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain("private");
    expect(JSON.stringify(result)).not.toContain("NO");
    expect(result?.message?.payload.hostname).toBe("Amble sample computer");
    expect(result?.message?.payload.features).toMatchObject({
      ownedSubscriptions: true,
      providersSnapshot: true,
      workspaceMultiplicity: true,
    });
    for (const type of [
      "providers_snapshot_update",
      "script_status",
      "remote.models.execute",
      "terminal_output",
      "future.event",
    ])
      expect(projectFixtureFrame({ type: "session", message: { type, payload: {} } })).toBeNull();
    expect(
      projectFixtureFrame({
        type: "session",
        message: { type: "agent_stream", payload: { agentId: "unrelated" } },
      }),
    ).toBeNull();
  });
  it("filters non-fixture agents and removes script launch information", () => {
    const result = projectFixtureFrame({
      type: "session",
      message: {
        type: "fetch_agents_response",
        payload: { entries: [{ agent: { id: agentId } }, { agent: { id: "other" } }] },
      },
    });
    expect(result?.message?.payload.entries).toHaveLength(1);
    const workspaces = projectFixtureFrame({
      type: "session",
      message: {
        type: "fetch_workspaces_response",
        payload: {
          entries: [{ id: "wks_test000000000004", scripts: [{ command: "NO" }] }, { id: "other" }],
        },
      },
    });
    expect(workspaces?.message?.payload.entries).toEqual([
      { id: "wks_test000000000004", scripts: [] },
    ]);
  });
});
