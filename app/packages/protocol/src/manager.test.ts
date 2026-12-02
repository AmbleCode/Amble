import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import { PromptTaskModeSchema } from "./task-mode.js";
import {
  ManagerInputSchema,
  ManagerLimitsSchema,
  ManagerRequestSchema,
  ManagerSelectedSourceSchema,
  ManagerScopeSchema,
  ManagerSourceEvidenceSchema,
  ManagerErrorCodeSchema,
} from "./manager.js";

const local = {
  id: "selected",
  title: "Annual report",
  hostId: "host",
  projectId: "finance",
  workspaceId: "reports",
  selectionRevision: 2,
  kind: "local",
  path: "reports/2025.pdf",
  format: "pdf",
};

describe("Manager admitted contract boundaries", () => {
  it("negotiates Manager through the actual session envelopes and keeps old task modes", () => {
    const request = {
      type: "manager.request",
      requestId: "resolve-1",
      input: { action: "resolve", scope: { kind: "host" } },
    };
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    const response = {
      type: "manager.response",
      payload: {
        requestId: "resolve-1",
        result: {
          ok: false,
          code: "MANAGER_UNAVAILABLE",
          message: "Manager unavailable",
          uncertain: false,
        },
      },
    };
    expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
    for (const mode of ["agent", "plan", "debug", "multitask", "ask", "manager"])
      expect(PromptTaskModeSchema.parse(mode)).toBe(mode);
  });
  it.each([
    "../private.txt",
    "reports/../../private.txt",
    "/etc/private",
    "C:/private",
    "C:private",
    "\\\\server\\share",
    "reports\\..\\private.txt",
    "reports/zero\0.txt",
  ])("refuses a source path outside project-relative addressing: %s", (path) => {
    expect(ManagerSelectedSourceSchema.safeParse({ ...local, path }).success).toBe(false);
  });
  it("accepts a selected nested project file without introducing an absolute root", () => {
    expect(ManagerSelectedSourceSchema.parse(local)).toEqual(local);
  });
  it.each(["http://example.com/item", "https://person:secret@example.com/item", "not a URL"])(
    "refuses unsafe or malformed connector addressing without throwing: %s",
    (url) => {
      expect(() =>
        ManagerSelectedSourceSchema.safeParse({
          ...local,
          kind: "connector",
          provider: "notion",
          url,
          path: undefined,
          format: undefined,
        }),
      ).not.toThrow();
      expect(
        ManagerSelectedSourceSchema.safeParse({
          id: "selected",
          title: "Item",
          hostId: "host",
          projectId: "finance",
          workspaceId: "reports",
          selectionRevision: 2,
          kind: "connector",
          provider: "notion",
          url,
        }).success,
      ).toBe(false);
    },
  );
  it("project scope requires the actual current chat as well as its project/workspace", () => {
    expect(
      ManagerScopeSchema.safeParse({
        kind: "project",
        projectId: "finance",
        workspaceId: "reports",
      }).success,
    ).toBe(false);
    expect(
      ManagerScopeSchema.parse({
        kind: "project",
        projectId: "finance",
        workspaceId: "reports",
        agentId: "current-chat",
      }).kind,
    ).toBe("project");
  });
  it("approval requires the reviewed proposal revision and digest, not a generic approval flag", () => {
    expect(
      ManagerInputSchema.safeParse({
        action: "approve",
        taskId: "task",
        expectedRevision: 7,
        approved: true,
      }).success,
    ).toBe(false);
    const input = {
      action: "approve",
      taskId: "task",
      expectedRevision: 7,
      proposalRevision: 2,
      proposalDigest: "a".repeat(64),
    };
    expect(
      ManagerRequestSchema.parse({ type: "manager.request", requestId: "stable-approval", input })
        .input,
    ).toEqual(input);
  });
  it("keeps semantic Manager intent on creation and shared queue envelopes", () => {
    const create = {
      type: "create_agent_request",
      requestId: "create",
      config: { provider: "claude", cwd: "/project" },
      taskMode: "manager",
    };
    expect(SessionInboundMessageSchema.parse(create)).toMatchObject({ taskMode: "manager" });
    const queue = {
      type: "shared_queue_stage_request",
      requestId: "stage",
      sourceLabel: "Computer",
      agentId: "chat",
      itemId: "message",
      text: "ordinary words",
      taskMode: "manager",
    };
    expect(SessionInboundMessageSchema.parse(queue)).toMatchObject({ taskMode: "manager" });
    expect(
      SessionInboundMessageSchema.parse({ ...create, taskMode: undefined }),
    ).not.toHaveProperty("taskMode", "manager");
  });
  it("keeps no-limit concurrency explicit and refuses invalid configured limits", () => {
    const limits = { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null };
    expect(ManagerLimitsSchema.parse(limits)).toEqual(limits);
    expect(ManagerLimitsSchema.safeParse({ ...limits, maxConcurrentWorkers: 0 }).success).toBe(
      false,
    );
    expect(
      ManagerLimitsSchema.safeParse({ ...limits, reportedCostUsd: Number.POSITIVE_INFINITY })
        .success,
    ).toBe(false);
  });
  it("source evidence cannot carry undeclared grants or credentials", () => {
    expect(
      ManagerSourceEvidenceSchema.safeParse({
        sourceId: "selected",
        hostId: "host",
        projectId: "finance",
        workspaceId: "reports",
        selectionRevision: 2,
        manifestRevision: 1,
        availability: "available",
        limited: false,
        passages: [],
        accessToken: "secret",
        grant: "owner",
      }).success,
    ).toBe(false);
  });
  it("retains explicit uncertain allocation and placement diagnostics", () => {
    expect(ManagerErrorCodeSchema.parse("MANAGER_RESOLUTION_UNCERTAIN")).toBe(
      "MANAGER_RESOLUTION_UNCERTAIN",
    );
    expect(ManagerErrorCodeSchema.parse("MANAGER_PLACEMENT_CHANGED")).toBe(
      "MANAGER_PLACEMENT_CHANGED",
    );
  });
});
