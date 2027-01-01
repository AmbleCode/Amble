import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/mobile-viewer/watch-companion/phone-source", async () => {
  return {
    pendingRequestsFor: (_session: unknown, agent: { pendingPermissions: unknown[] }) =>
      agent.pendingPermissions,
    watchApprovalFor: ({ pendingPermissions }: { pendingPermissions: Request[] }) => {
      const request = pendingPermissions[0]!;
      return pendingPermissions.length === 1 && request.kind === "tool"
        ? { requestId: request.id, title: "Run a command", detail: request.description }
        : undefined;
    },
  };
});
vi.mock("@/features/cross-host/cross-host-orchestration", () => ({
  prepareCrossHostPermissionResponse: (_requests: unknown, _id: string, answer: unknown) => answer,
}));

import { carPlayAnswer, carPlayJobs, carPlayPrompt, type CarPlayJobSessions } from "./jobs";

interface Request {
  id: string;
  kind: string;
  description?: string;
  input?: Record<string, unknown>;
}

const tool = (description: string) =>
  [{ id: "r1", kind: "tool", description }] as never as Parameters<typeof carPlayPrompt>[0];

const question = [
  {
    id: "q1",
    kind: "question",
    input: {
      questions: [
        {
          question: "Ship it?",
          header: "Ship",
          options: [{ label: "Yes" }, { label: "Not yet" }],
        },
      ],
    },
  },
] as never as Parameters<typeof carPlayPrompt>[0];

describe("answering an agent from the car", () => {
  it("offers a one-time allow only when the whole command fits on screen", () => {
    expect(carPlayPrompt(tool("npm test")).choices.map((choice) => choice.id)).toEqual([
      "allow",
      "deny",
    ]);
    expect(carPlayPrompt(tool("x".repeat(200))).choices.map((choice) => choice.id)).toEqual([
      "deny",
    ]);
    expect(carPlayAnswer(tool("x".repeat(200)), "r1", "allow")).toBeNull();
  });

  it("answers a question with the tapped option", () => {
    expect(carPlayAnswer(question, "q1", "option-1")).toMatchObject({
      behavior: "allow",
      updatedInput: { answers: { "Ship it?": "Not yet" } },
    });
  });

  it("answers nothing once the request has changed", () => {
    expect(carPlayAnswer(tool("npm test"), "old", "allow")).toBeNull();
  });

  it("lists who needs the person, then working, then idle agents on online computers", () => {
    const agent = (id: string, status: string, pending: unknown[], at: number) => ({
      id,
      status,
      title: id,
      pendingPermissions: pending,
      lastActivityAt: new Date(at),
      parentAgentId: null,
    });
    const sessions = {
      h: {
        pendingPermissions: new Map(),
        agents: new Map(
          [
            agent("working", "running", [], 9),
            agent("idle", "idle", [], 10),
            agent("closed", "closed", [], 11),
            agent("asking", "running", tool("npm test"), 1),
          ].map((row) => [row.id, row]),
        ),
      },
    } as never as CarPlayJobSessions;
    const names = { host: () => "Mac", bot: () => undefined };
    const jobs = carPlayJobs(sessions, names, new Set(["h"]));
    expect(jobs.map((job) => [job.agentId, job.detail])).toEqual([
      ["asking", "Needs you · Mac"],
      ["working", "Working · Mac"],
      ["idle", "Idle · Mac"],
    ]);
    expect(carPlayJobs(sessions, names, new Set()).map((job) => job.agentId)).toEqual([
      "asking",
      "working",
    ]);
    const many = {
      h: {
        pendingPermissions: new Map(),
        agents: new Map(
          Array.from({ length: 20 }, (_, index) => agent(`idle-${index}`, "idle", [], index)).map(
            (row) => [row.id, row],
          ),
        ),
      },
    } as never as CarPlayJobSessions;
    expect(carPlayJobs(many, names, new Set(["h"]))).toHaveLength(12);
  });
});
