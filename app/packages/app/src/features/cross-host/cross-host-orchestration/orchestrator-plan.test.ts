import { describe, expect, it, vi } from "vitest";
import {
  buildOrchestratorPlanPrompt,
  CROSS_HOST_ORCHESTRATOR_OUTPUT_SCHEMA,
  CROSS_HOST_PLAN_TIMEOUT_MS,
  extractJsonObject,
  parseOrchestratorPlan,
  requestOrchestratorAssignments,
  type CrossHostOrchestratorClient,
  type CrossHostPlanHostDescriptor,
} from "./orchestrator-plan";

const macDevice = {
  serverId: "mac-1",
  displayName: "Mac",
  platform: "macos",
  project: "amble",
  workspace: "main",
  branch: "main",
};
const windowsDevice = {
  serverId: "windows-1",
  displayName: "Windows",
  platform: "windows",
  project: "amble",
  workspace: "main",
  branch: "main",
};

const hosts: CrossHostPlanHostDescriptor[] = [
  { ...macDevice, models: [{ provider: "claude", model: "opus" }] },
  { ...windowsDevice, models: [] },
];

describe("buildOrchestratorPlanPrompt", () => {
  it("describes each target computer, its platform, workspace, and models", () => {
    const prompt = buildOrchestratorPlanPrompt({ task: "build and test", hosts });
    expect(prompt).toContain(
      "- mac-1 (Mac) · [macos] · project amble · workspace main · branch main · models claude/opus",
    );
    expect(prompt).toContain(
      "- windows-1 (Windows) · [windows] · project amble · workspace main · branch main",
    );
    expect(prompt).toContain("build and test");
    expect(prompt).toContain("never invent an id");
  });

  it("shares the coordinating computer's context when provided", () => {
    const prompt = buildOrchestratorPlanPrompt({ task: "build", hosts, main: macDevice });
    expect(prompt).toContain("Coordinating computer (main):");
    expect(prompt).toContain(
      "- mac-1 (Mac) · [macos] · project amble · workspace main · branch main",
    );
  });

  it("forbids tool use so the planner stays a single turn", () => {
    const prompt = buildOrchestratorPlanPrompt({ task: "build", hosts });
    expect(prompt).toContain("Do not read files, run commands, ask questions, or use any tools");
  });
});

describe("extractJsonObject", () => {
  it("reads bare, fenced, and prose-wrapped objects", () => {
    expect(extractJsonObject('{"assignments":[]}')).toEqual({ assignments: [] });
    expect(extractJsonObject('```json\n{"assignments":[]}\n```')).toEqual({ assignments: [] });
    expect(extractJsonObject('Here is the plan:\n{"assignments":[]}\nDone.')).toEqual({
      assignments: [],
    });
  });

  it("returns null for non-object output", () => {
    expect(extractJsonObject("no json here")).toBeNull();
    expect(extractJsonObject("")).toBeNull();
    expect(extractJsonObject(null)).toBeNull();
  });
});

describe("parseOrchestratorPlan", () => {
  const allowed = new Set(["mac-1", "windows-1"]);

  it("keeps only assignments to allowed hosts with a non-empty prompt", () => {
    const result = parseOrchestratorPlan(
      JSON.stringify({
        assignments: [
          { serverId: "mac-1", prompt: " build the mac app " },
          { serverId: "windows-1", prompt: "" },
          { serverId: "intruder", prompt: "do something else" },
          { serverId: "windows-1", prompt: "build the windows app" },
        ],
      }),
      allowed,
    );
    expect(result).toEqual({
      status: "parsed",
      assignments: [
        { serverId: "mac-1", prompt: "build the mac app" },
        { serverId: "windows-1", prompt: "build the windows app" },
      ],
    });
  });

  it("reports why a plan is unusable", () => {
    expect(parseOrchestratorPlan("not json", allowed)).toEqual({
      status: "invalid",
      reason: "no-json",
    });
    expect(parseOrchestratorPlan('{"assignments":"nope"}', allowed)).toEqual({
      status: "invalid",
      reason: "bad-shape",
    });
    expect(
      parseOrchestratorPlan('{"assignments":[{"serverId":"other","prompt":"x"}]}', allowed),
    ).toEqual({ status: "invalid", reason: "no-known-hosts" });
  });

  it("rejects multiple assignments to the same host before they can create duplicate workers", () => {
    expect(
      parseOrchestratorPlan(
        JSON.stringify({
          assignments: [
            { serverId: "mac-1", prompt: "build mac" },
            { serverId: " mac-1 ", prompt: "test mac" },
          ],
        }),
        allowed,
      ),
    ).toEqual({ status: "invalid", reason: "bad-shape" });
  });
});

describe("requestOrchestratorAssignments", () => {
  it("creates a schema-bound agent, waits, and parses the reply", async () => {
    const client: CrossHostOrchestratorClient = {
      createAgent: vi.fn(async () => ({ id: "planner-1" })),
      waitForFinish: vi.fn(async () => ({
        status: "idle",
        lastMessage: '{"assignments":[{"serverId":"mac-1","prompt":"build mac"}]}',
        error: null,
      })),
    };

    const result = await requestOrchestratorAssignments({
      client,
      task: "build and test",
      hosts,
      orchestrator: { provider: "claude", model: "opus" },
      workspace: { id: "ws-primary", cwd: "/repo" },
      clientMessageId: "task-1:primary",
    });

    expect(result).toEqual({
      status: "parsed",
      assignments: [{ serverId: "mac-1", prompt: "build mac" }],
    });
    expect(client.createAgent).toHaveBeenCalledWith({
      provider: "claude",
      cwd: "/repo",
      model: "opus",
      workspaceId: "ws-primary",
      initialPrompt: expect.stringContaining("build and test"),
      outputSchema: CROSS_HOST_ORCHESTRATOR_OUTPUT_SCHEMA,
      clientMessageId: "task-1:primary",
      confirmRemoteAgent: true,
      internal: true,
    });
    expect(client.waitForFinish).toHaveBeenCalledWith("planner-1", CROSS_HOST_PLAN_TIMEOUT_MS);
  });

  it("returns a typed failure when creation or the run fails", async () => {
    const createFailure: CrossHostOrchestratorClient = {
      createAgent: vi.fn(async () => {
        throw new Error("provider sign-in required");
      }),
      waitForFinish: vi.fn(),
    };
    expect(
      await requestOrchestratorAssignments({
        client: createFailure,
        task: "build",
        hosts,
        orchestrator: { provider: "claude", model: "opus" },
        workspace: { id: "ws-primary", cwd: "/repo" },
        clientMessageId: "task-1:primary",
      }),
    ).toEqual({ status: "unavailable", message: "provider sign-in required" });

    const runFailure: CrossHostOrchestratorClient = {
      createAgent: vi.fn(async () => ({ id: "planner-1" })),
      waitForFinish: vi.fn(async () => ({
        status: "error",
        lastMessage: null,
        error: "model crashed",
      })),
    };
    expect(
      await requestOrchestratorAssignments({
        client: runFailure,
        task: "build",
        hosts,
        orchestrator: { provider: "claude", model: "opus" },
        workspace: { id: "ws-primary", cwd: "/repo" },
        clientMessageId: "task-1:primary",
      }),
    ).toEqual({ status: "unavailable", message: "model crashed" });
  });
});
