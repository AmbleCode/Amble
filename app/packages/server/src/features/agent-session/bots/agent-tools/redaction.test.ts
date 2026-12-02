import { expect, test } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SessionOutboundMessage } from "../../../../server/messages.js";
import { redactBotsAgentDiscovery } from "./redaction.js";

const agent = {
  id: "agent",
  labels: { [SONG_AGENT_DESCRIPTOR_LABEL]: "private-specialist-definition", purpose: "retain" },
};
test.each([
  { type: "fetch_agents_response", payload: { entries: [{ agent }] } },
  { type: "fetch_agent_history_response", payload: { entries: [{ agent }] } },
  { type: "agent_update", payload: { kind: "upsert", agent } },
  { type: "fetch_agent_response", payload: { agent } },
  {
    type: "fetch_agent_timeline_response",
    payload: { agent, entries: [{ type: "assistant_message", text: "Retain canonical chat" }] },
  },
  { type: "cancel_agent_response", payload: { agent } },
  { type: "agent_status", payload: { info: agent } },
  { type: "clear_agent_attention_response", payload: { agents: [agent] } },
  {
    type: "wait_for_finish_response",
    payload: { final: agent, lastMessage: "Retain canonical chat" },
  },
  { type: "status", payload: { status: "agent_resumed", agent } },
])(
  "Developer %j egress strips only owner discovery metadata without mutating owner data",
  (raw) => {
    const filtered = redactBotsAgentDiscovery(raw as unknown as SessionOutboundMessage);
    expect(JSON.stringify(filtered)).not.toContain("private-specialist-definition");
    expect(JSON.stringify(filtered)).toContain('"purpose":"retain"');
    expect(agent.labels[SONG_AGENT_DESCRIPTOR_LABEL]).toBe("private-specialist-definition");
    if (JSON.stringify(raw).includes("Retain canonical chat"))
      expect(JSON.stringify(filtered)).toContain("Retain canonical chat");
  },
);

test("explicitly published definitions, unrelated results and removal fences keep their existing owners", () => {
  for (const raw of [
    {
      type: "song.specialists.response",
      payload: { result: { records: [{ instructions: "Explicitly shared" }] } },
    },
    { type: "agent_update", payload: { kind: "remove", agentId: "agent" } },
  ])
    expect(redactBotsAgentDiscovery(raw as unknown as SessionOutboundMessage)).toBe(raw);
  expect(redactBotsAgentDiscovery(null)).toBeNull();
});

test("minimal updates, deleted status, nullable snapshots and unknown status data retain their exact content", () => {
  for (const raw of [
    {
      type: "agent_update",
      payload: { kind: "upsert", agent: { id: "mine" }, subscriptionId: "agents" },
    },
    { type: "status", payload: { status: "agent_deleted", agentId: "mine" } },
    { type: "fetch_agent_response", payload: { agent: null } },
    { type: "status", payload: { status: "future_status", agent: 42 } },
  ])
    expect(redactBotsAgentDiscovery(raw as unknown as SessionOutboundMessage)).toEqual(raw);
});
