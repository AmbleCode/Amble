import { expect, test } from "vitest";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { StreamItem } from "@/types/stream";
import { buildLiveWireRows, type LiveWireSession } from "./model";

function session(): LiveWireSession {
  const agents = new Map<string, Agent>();
  for (const [id, parentAgentId] of [
    ["parent", null],
    ["worker", "parent"],
  ]) {
    agents.set(id!, {
      id,
      title: id,
      parentAgentId,
      workspaceId: "ws",
      status: "idle",
      turn: { phase: "idle" },
    } as Agent);
  }
  return {
    agents,
    workspaces: new Map([
      [
        "ws",
        { id: "ws", projectId: "project", projectDisplayName: "Harbor" } as WorkspaceDescriptor,
      ],
    ]),
    agentTasks: new Map([
      ["worker", [{ text: "Review auth", completed: false, status: "in_progress" }]],
    ]),
    agentStreamTail: new Map(),
    agentStreamHead: new Map(),
  };
}
const scope = { serverIds: ["a", "b"], serverId: null, projectKey: null };

test("provider subagent calls and explicit handoff calls retain actual status and event time", () => {
  const data = session();
  const timestamp = new Date(200);
  const calls: StreamItem[] = [
    {
      kind: "tool_call",
      id: "child",
      timestamp,
      payload: {
        source: "agent",
        data: {
          provider: "claude",
          callId: "child",
          name: "Agent",
          status: "running",
          error: null,
          detail: { type: "sub_agent", description: "Audit isolation", log: "" },
        },
      },
    },
    {
      kind: "tool_call",
      id: "handoff",
      timestamp,
      payload: {
        source: "agent",
        data: {
          provider: "claude",
          callId: "handoff",
          name: "handoff",
          status: "completed",
          error: null,
          detail: { type: "unknown", input: { instructions: "Continue the review" }, output: null },
        },
      },
    },
  ];
  (data.agentStreamTail as Map<string, StreamItem[]>).set("parent", calls);
  const rows = buildLiveWireRows({ a: data }, scope);
  expect(rows.find((row) => row.text === "Audit isolation")).toMatchObject({
    kind: "assignment",
    status: "running",
    timestamp,
  });
  expect(rows.find((row) => row.kind === "handoff")).toMatchObject({
    text: "Continue the review",
    timestamp,
  });
});

test("relationships do not disclose a parent in another project", () => {
  const data = session();
  (data.workspaces as Map<string, WorkspaceDescriptor>).set("other", {
    id: "other",
    projectId: "secret",
  } as WorkspaceDescriptor);
  (data.agents as Map<string, Agent>).get("parent")!.workspaceId = "other";
  expect(buildLiveWireRows({ a: data }, scope).map((row) => row.kind)).toEqual(["task"]);
});

test("assignments and provider tasks are snapshots without invented timestamps", () => {
  const rows = buildLiveWireRows({ a: session() }, scope);
  expect(rows.map((row) => row.kind)).toEqual(["assignment", "task"]);
  expect(rows.every((row) => row.timestamp === null)).toBe(true);
  expect(rows[0].text).toBe("parent → worker");
  expect(rows[1].status).toBe("in_progress");
});
test("same project IDs on two computers never cross scope; removed hosts are excluded", () => {
  expect(
    buildLiveWireRows(
      { a: session(), b: session() },
      { ...scope, projectKey: "b\u0000project" },
    ).every((row) => row.serverId === "b"),
  ).toBe(true);
  expect(
    buildLiveWireRows(
      { a: session(), b: session() },
      { ...scope, serverIds: ["a"], serverId: "b" },
    ),
  ).toEqual([]);
});
test("archived or absent parents never disclose a relationship", () => {
  const data = session();
  (data.agents as Map<string, Agent>).delete("parent");
  expect(buildLiveWireRows({ a: data }, scope).map((row) => row.kind)).toEqual(["task"]);
  (data.agents as Map<string, Agent>).get("worker")!.archivedAt = new Date();
  expect(buildLiveWireRows({ a: data }, scope)).toEqual([]);
});
test("cached coordination calls deduplicate head/tail and exclude ordinary tool calls", () => {
  const data = session();
  const call = {
    kind: "tool_call",
    id: "message",
    timestamp: new Date(100),
    payload: {
      source: "orchestrator",
      data: {
        toolCallId: "call",
        toolName: "send_agent_prompt",
        arguments: { prompt: "Please review" },
        status: "completed",
      },
    },
  } as StreamItem;
  (data.agentStreamTail as Map<string, StreamItem[]>).set("parent", [call]);
  (data.agentStreamHead as Map<string, StreamItem[]>).set("parent", [
    call,
    {
      ...call,
      id: "shell",
      payload: {
        source: "orchestrator",
        data: { toolCallId: "shell", toolName: "shell", arguments: {}, status: "completed" },
      },
    } as StreamItem,
  ]);
  const rows = buildLiveWireRows({ a: data }, scope);
  expect(rows.filter((row) => row.kind === "message")).toHaveLength(1);
  expect(rows[0]).toMatchObject({ text: "Please review", agentId: "parent", status: "completed" });
});
