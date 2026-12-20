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
  it("allows host-local dictation without opening other audio controls", () => {
    for (const type of [
      "dictation_stream_start",
      "dictation_stream_chunk",
      "dictation_stream_finish",
      "dictation_stream_cancel",
    ])
      expect(fixtureRequestAllowed({ type })).toBe(true);
    expect(fixtureRequestAllowed({ type: "set_voice_mode", enabled: true, agentId })).toBe(false);
    expect(fixtureRequestAllowed({ type: "voice_audio_chunk", audio: "AAAA" })).toBe(false);
  });
  it("projects host voice readiness and strips debug-recording paths from dictation", () => {
    const voice = {
      dictation: { enabled: true, reason: "" },
      voice: { enabled: false, reason: "Voice mode is off." },
    };
    const ambleVoice = { version: 1, code: "ready", usage: { tier: "guest" } };
    const result = projectFixtureFrame({
      type: "session",
      message: {
        type: "status",
        payload: {
          status: "server_info",
          protocolVersion: 1,
          serverId: "sample",
          version: "0.2.7",
          capabilities: {
            voice,
            ambleVoice,
            accounts: ["private"],
          },
        },
      },
    });
    expect(result?.message?.payload.capabilities).toEqual({
      voice,
      ambleVoice,
      terminals: { enabled: false, reason: "PREVIEW_TEST_SCOPE" },
    });
    expect(JSON.stringify(result)).not.toContain("private");
    for (const type of [
      "dictation_stream_ack",
      "dictation_stream_finish_accepted",
      "dictation_stream_partial",
      "dictation_stream_final",
      "dictation_stream_error",
    ]) {
      const frame = projectFixtureFrame({
        type: "session",
        message: {
          type,
          payload: { dictationId: "d", text: "hi", debugRecordingPath: "C:\\private\\rec.wav" },
        },
      });
      expect(frame?.message?.type).toBe(type);
      expect(frame?.message?.payload).toEqual({ dictationId: "d", text: "hi" });
    }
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
