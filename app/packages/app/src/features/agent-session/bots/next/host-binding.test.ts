import { describe, expect, it } from "vitest";
import type { Agent } from "@/stores/session-store";
import type { PendingPermission } from "@/types/shared";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import {
  answerKeyOf,
  chooseFrameHost,
  chooseReportsHost,
  deviceBotOrder,
  deviceRooms,
  seamAgentsOf,
  seamQuestionsOf,
  seamRequestsOf,
} from "./host-binding";

function dot(id: string, patch: Partial<Dot> = {}): Dot {
  return { id, name: id, instructions: "", spaceId: null, ...patch };
}

function chat(dotId: string, serverId: string, createdAt: number): DotChat {
  return {
    draftId: `${dotId}-${createdAt}`,
    dotId,
    pageId: null,
    title: "Chat",
    createdAt,
    serverId,
    workspaceId: null,
    agentId: null,
  };
}

function data(patch: Partial<DotsData>): DotsData {
  return { ...emptyDotsData(), ...patch };
}

function agent(id: string, patch: Partial<Agent> = {}): Agent {
  return {
    id,
    status: "idle",
    title: `Agent ${id}`,
    updatedAt: new Date(5_000),
    ...patch,
  } as Agent;
}

function question(id: string, agentId: string, input?: Record<string, unknown>): PendingPermission {
  return {
    key: `${agentId}:${id}`,
    agentId,
    request: { id, provider: "claude", name: "AskUserQuestion", kind: "question", input },
  } as PendingPermission;
}

const online = (serverId: string, botsDocument = true) => ({
  serverId,
  online: true,
  botsDocument,
});

describe("the host Bots reads from", () => {
  it("is the open Bot's computer when it is reachable and keeps Bots", () => {
    const saved = data({
      dots: [dot("writer")],
      chats: [chat("writer", "laptop", 1)],
      selectedDotId: "writer",
    });
    expect(chooseFrameHost(saved, [online("desk"), online("laptop")])).toBe("laptop");
  });

  it("is another reachable one when that computer is offline or keeps no Bots", () => {
    const saved = data({
      dots: [dot("writer")],
      chats: [chat("writer", "laptop", 1)],
      selectedDotId: "writer",
    });
    expect(chooseFrameHost(saved, [online("desk"), { ...online("laptop"), online: false }])).toBe(
      "desk",
    );
    expect(chooseFrameHost(saved, [online("desk"), online("laptop", false)])).toBe("desk");
  });

  it("is none when no computer that keeps Bots is reachable", () => {
    expect(chooseFrameHost(data({}), [])).toBeNull();
    expect(chooseFrameHost(data({}), [online("desk", false)])).toBeNull();
  });
});

describe("what the seams are told about loaded agents", () => {
  it("lists foreground agents and whether each is running", () => {
    const agents = new Map([
      ["a", agent("a", { status: "running" })],
      ["b", agent("b")],
      ["c", agent("c", { background: true, status: "running" })],
    ]);
    expect(seamAgentsOf(agents)).toEqual([
      { id: "a", title: "Agent a", running: true, updatedAt: 5_000, lastMessage: null },
      { id: "b", title: "Agent b", running: false, updatedAt: 5_000, lastMessage: null },
    ]);
  });

  it("marks an unseen, failed or waiting agent, and nothing on a plain one", () => {
    const agents = new Map([
      ["a", agent("a", { requiresAttention: true })],
      ["b", agent("b", { status: "error" })],
      ["c", agent("c", { status: "initializing" })],
    ]);
    expect(seamAgentsOf(agents)).toMatchObject([
      { id: "a", unread: true },
      { id: "b", failed: true },
      { id: "c", unsettled: true },
    ]);
  });

  it("lists only the host's own questions, with where a typed answer goes", () => {
    const one = { questions: [{ header: "Name", question: "What should I call it?" }] };
    const choices = {
      questions: [{ header: "Color", question: "Which?", options: [{ label: "Blue" }] }],
    };
    const two = {
      questions: [
        { header: "A", question: "First?" },
        { header: "B", question: "Second?" },
      ],
    };
    const tool = {
      ...question("tool", "a"),
      request: { id: "tool", provider: "claude", name: "Bash", kind: "tool" },
    } as PendingPermission;
    const pending = new Map([
      ["1", question("q1", "a", one)],
      ["2", question("q2", "a", choices)],
      ["3", question("q3", "a", two)],
      ["4", tool],
    ]);
    const asked = seamQuestionsOf(pending, new Map([["a", agent("a")]]));
    expect(asked).toEqual([
      {
        id: "q1",
        agentId: "a",
        question: "What should I call it?",
        createdAt: 5_000,
        answerKey: "Name",
        input: one,
      },
      { id: "q2", agentId: "a", question: "Which?", createdAt: 5_000, input: choices },
      { id: "q3", agentId: "a", question: "First?", createdAt: 5_000, input: two },
    ]);
    // Everything else is listed only to open its chat, with none of its input.
    expect(seamRequestsOf(pending, new Map([["a", agent("a")]]))).toEqual([
      { id: "tool", agentId: "a", summary: "Bash", createdAt: 5_000 },
    ]);
    expect(answerKeyOf(undefined)).toBeNull();
    expect(answerKeyOf({ questions: [{ question: "No header" }] })).toBeNull();
  });
});

describe("the device's Bots order", () => {
  it("is the dragged order, then the Bots that sit in a project", () => {
    const saved = data({
      dots: [dot("a"), dot("b"), dot("c"), dot("d")],
      projects: [{ id: "p", name: "P", dotIds: ["d"], spaceId: null }],
      messageOrder: ["bot:c", "bot:a", "bot:b"],
    });
    const order = deviceBotOrder(saved);
    expect(order.slice(0, 3)).toEqual(["c", "a", "b"]);
    expect(order).toContain("d");
    expect(order).toHaveLength(4);
  });
});

describe("team chats", () => {
  it("list each project with its Coordinator first once it exists, and its newest chat's agent", () => {
    const project = {
      id: "p1",
      name: " Launch ",
      spaceId: null,
      dotIds: ["writer", "scout", "gone"],
    };
    const base = data({
      dots: [dot("writer"), dot("scout")],
      projects: [project, { id: "p2", name: "", spaceId: null, dotIds: [] }],
    });
    // No Coordinator yet: the project is still listed, with only its Bots.
    expect(deviceRooms(base)).toEqual([
      {
        id: "p1",
        name: "Launch",
        coordinatorId: "coordinator-p1",
        botIds: ["writer", "scout"],
        agentId: null,
        createdAt: 0,
      },
      {
        id: "p2",
        name: "Project",
        coordinatorId: "coordinator-p2",
        botIds: [],
        agentId: null,
        createdAt: 0,
      },
    ]);
    const coordinatorChat = (draftId: string, createdAt: number, agentId: string): DotChat => ({
      ...chat("coordinator-p1", "host", createdAt),
      draftId,
      agentId,
    });
    const withCoordinator = data({
      dots: [dot("writer"), dot("scout"), dot("coordinator-p1")],
      projects: [project],
      chats: [coordinatorChat("old", 1, "agent-old"), coordinatorChat("new", 5, "agent-new")],
    });
    expect(deviceRooms(withCoordinator)).toEqual([
      {
        id: "p1",
        name: "Launch",
        coordinatorId: "coordinator-p1",
        botIds: ["coordinator-p1", "writer", "scout"],
        agentId: "agent-new",
        createdAt: 5,
      },
    ]);
  });
});

describe("the computer the reports inbox is shown for", () => {
  const saved = data({
    dots: [dot("writer")],
    chats: [chat("writer", "laptop", 1)],
    selectedDotId: "writer",
  });
  const offline = (serverId: string) => ({ serverId, online: false });

  it("stays on Bots' own computer while it is offline, whatever the rest of Home reads", () => {
    expect(chooseReportsHost(saved, [offline("laptop")], null)).toBe("laptop");
    expect(chooseReportsHost(saved, [online("desk"), offline("laptop")], "desk")).toBe("laptop");
    expect(chooseReportsHost(data({}), [offline("desk")], null)).toBe("desk");
  });

  it("is the one Home reads otherwise", () => {
    expect(chooseReportsHost(saved, [online("desk"), online("laptop")], "laptop")).toBe("laptop");
    expect(chooseReportsHost(data({}), [offline("laptop"), online("desk")], "desk")).toBe("desk");
    expect(chooseReportsHost(saved, [online("desk")], "desk")).toBe("desk");
    expect(chooseReportsHost(data({}), [], null)).toBeNull();
  });
});
