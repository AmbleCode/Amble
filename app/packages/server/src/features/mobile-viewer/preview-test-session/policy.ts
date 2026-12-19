export const fixturePermissions = ["workspace.read", "workspace.write", "daemon.read"] as const;
export const fixtureNames = [
  "harbor-kitchen",
  "restaurant-demo",
  "phone-test-app",
  "feature-playground",
];
export const fixtureProjectIds = fixtureNames.map(
  (_, i) => `prj_test${String(i + 1).padStart(12, "0")}`,
);
export const fixtureWorkspaceIds = fixtureNames.map(
  (_, i) => `wks_test${String(i + 1).padStart(12, "0")}`,
);
export const fixtureAgentIds = new Set(
  Array.from({ length: 7 }, (_, i) => `7e11b000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`),
);
const reads = new Set([
  "project.list.request",
  "fetch_workspaces_request",
  "fetch_agents_request",
  "fetch_agent_history_request",
  "client_heartbeat",
  "session.events.set_subscription.request",
  "subscription.release.request",
]);
/** Host-local dictation: the sample computer transcribes with its own speech model. */
const dictationRequests = new Set([
  "dictation_stream_start",
  "dictation_stream_chunk",
  "dictation_stream_finish",
  "dictation_stream_cancel",
]);
const dictationResponses = new Set([
  "dictation_stream_ack",
  "dictation_stream_finish_accepted",
  "dictation_stream_partial",
  "dictation_stream_final",
  "dictation_stream_error",
]);
const agentReads = new Set([
  "fetch_agent_request",
  "fetch_agent_timeline_request",
  "agent.timeline.list_prompts.request",
  "agent.prompts.history.request",
  "clear_agent_attention",
]);
const outbound = new Set([
  "rpc_error",
  "project.list.response",
  "project.update",
  "fetch_workspaces_response",
  "workspace_update",
  "fetch_agents_response",
  "fetch_agent_history_response",
  "agent_update",
  "fetch_agent_response",
  "fetch_agent_timeline_response",
  "agent.timeline.list_prompts.response",
  "agent.prompts.history.response",
  "agent.timeline.set_subscription.response",
  "session.events.set_subscription.response",
  "subscription.release.response",
  "send_agent_message_response",
  "set_agent_model_response",
  "agent.config.apply.response",
  "clear_agent_attention_response",
  "client_heartbeat_response",
  "agent_stream",
  "agent_status",
  "agent_attention_required",
  "agent.timeline.replacement",
  ...dictationResponses,
]);
const voiceCapabilityKeys = ["voice", "ambleVoice", "ambleVoiceDaily"] as const;
type JsonObject = Record<string, unknown>;
export function record(value: unknown): JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}
function records(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.map(record) : [];
}
export interface FixtureFrame {
  type: string;
  message?: { type: string; payload: JsonObject };
}

/** Restriction in addition to Developer policy. New RPCs default to denied. */
export function fixtureRequestAllowed(
  value: unknown,
  modelIds: ReadonlySet<string> = new Set(["ten-second-stream"]),
): boolean {
  const input = record(value);
  if (reads.has(String(input.type))) return true;
  if (dictationRequests.has(String(input.type))) return true;
  if (input.type === "agent.timeline.set_subscription.request")
    return (
      Array.isArray(input.agentIds) &&
      input.agentIds.every((id) => typeof id === "string" && fixtureAgentIds.has(id))
    );
  if (typeof input.agentId !== "string" || !fixtureAgentIds.has(input.agentId)) return false;
  if (agentReads.has(String(input.type))) return true;
  if (input.type === "set_agent_model_request")
    return typeof input.modelId === "string" && modelIds.has(input.modelId);
  if (input.type === "agent.config.apply.request") {
    const config = record(input.config);
    return (
      Object.keys(config).every((key) => key === "modelId" || key === "providerId") &&
      (config.providerId === undefined || config.providerId === "mock") &&
      typeof config.modelId === "string" &&
      modelIds.has(config.modelId)
    );
  }
  return (
    input.type === "send_agent_message_request" &&
    typeof input.text === "string" &&
    input.sourceAgentId === undefined &&
    Buffer.byteLength(input.text) <= 8192 &&
    [input.images, input.attachments].every(
      (item) => item === undefined || (Array.isArray(item) && item.length === 0),
    )
  );
}

/** Voice readiness and the guest allowance carry no account, route or host identity. */
function voiceCapabilities(value: unknown): JsonObject {
  const capabilities = record(value);
  const projected: JsonObject = {};
  for (const key of voiceCapabilityKeys) {
    if (capabilities[key] !== undefined) projected[key] = capabilities[key];
  }
  return projected;
}

function serverInfo(payload: JsonObject): FixtureFrame {
  return {
    type: "session",
    message: {
      type: "status",
      payload: {
        status: "server_info",
        protocolVersion: payload.protocolVersion,
        serverId: payload.serverId,
        hostname: "Amble sample computer",
        version: payload.version,
        permissions: [...fixturePermissions],
        capabilities: {
          ...voiceCapabilities(payload.capabilities),
          terminals: { enabled: false, reason: "PREVIEW_TEST_SCOPE" },
        },
        features: {
          stableProjectIdentity: true,
          providersSnapshot: true,
          ownedSubscriptions: true,
          workspaceMultiplicity: true,
          selectiveAgentTimeline: true,
          explicitEventSubscriptions: true,
          canonicalSubmittedPrompts: true,
          workspaceAttention: true,
        },
      },
    },
  };
}
function projectDirectories(type: string, payload: JsonObject): boolean {
  if (type === "fetch_agents_response" || type === "fetch_agent_history_response")
    payload.entries = records(payload.entries).filter((entry) =>
      fixtureAgentIds.has(String(record(entry.agent).id)),
    );
  if (type === "fetch_workspaces_response") {
    payload.entries = records(payload.entries)
      .filter((entry) => fixtureWorkspaceIds.includes(String(entry.id)))
      .map((entry) => Object.assign({}, entry, { scripts: [] }));
    payload.archivedEntries = undefined;
  }
  if (type === "workspace_update") {
    const workspace = record(payload.workspace);
    if (payload.workspace && !fixtureWorkspaceIds.includes(String(workspace.id))) return false;
    if (payload.workspace) workspace.scripts = [];
  }
  return true;
}
/** Debug recordings and their host paths stay on the computer. */
function fixturePayload(type: string, payload: JsonObject): JsonObject {
  if (!dictationResponses.has(type) || !("debugRecordingPath" in payload)) return payload;
  const { debugRecordingPath: _debugRecordingPath, ...withoutPath } = payload;
  return withoutPath;
}
/** Last outgoing gate also covers broadcasts, server_info and binary traffic. */
export function projectFixtureFrame(value: unknown): FixtureFrame | null {
  const frame = record(value);
  if (frame.type === "pong") return { type: "pong" };
  if (frame.type !== "session") return null;
  const message = record(frame.message);
  const type = String(message.type);
  const payload = record(message.payload);
  if (type === "status" && payload.status === "server_info") return serverInfo(payload);
  if (!outbound.has(type)) return null;
  if (payload.agentId && !fixtureAgentIds.has(String(payload.agentId))) return null;
  if (payload.agent && !fixtureAgentIds.has(String(record(payload.agent).id))) return null;
  if (!projectDirectories(type, payload)) return null;
  return { type: "session", message: { type, payload: fixturePayload(type, payload) } };
}
