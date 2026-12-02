import { describe, expect, it } from "vitest";
import {
  AgentEngineeringRequestSchema,
  AgentEngineeringResponseSchema,
} from "./agent-engineering.js";
import { SelectedConfigurationDraftSchema } from "./configuration-preflight.js";

const invalidPaths = [
  "../outside.md",
  "/outside.md",
  "C:/outside.md",
  "folder\\outside.md",
  "folder/\u0000outside.md",
  "folder/\toutside.md",
  "folder/\u001foutside.md",
  "folder/\u007foutside.md",
];

const base = {
  type: "workspace.engineering.request",
  requestId: "request",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  cwd: "/project",
};
describe("agent engineering wire boundary", () => {
  it("accepts bounded manual context selection without adding execution controls", () => {
    const input = {
      ...base,
      input: {
        action: "context.prepare",
        request: {
          objective: "Review a UI bug",
          selectedIds: ["project:ui"],
          excludedIds: ["deploy"],
          mode: "manual",
        },
      },
    };
    expect(AgentEngineeringRequestSchema.parse(input)).toEqual(input);
    expect(AgentEngineeringRequestSchema.safeParse({ ...input, permissions: "all" }).success).toBe(
      false,
    );
  });
  it("refuses automatic loading or arbitrary execution action fields", () => {
    expect(
      AgentEngineeringRequestSchema.safeParse({
        ...base,
        input: { action: "execute", command: "run" },
      }).success,
    ).toBe(false);
    expect(
      AgentEngineeringRequestSchema.safeParse({
        ...base,
        input: {
          action: "context.prepare",
          request: {
            objective: "Review",
            selectedIds: [],
            excludedIds: [],
            mode: "auto",
          },
        },
      }).success,
    ).toBe(false);
  });
  it.each(invalidPaths)("refuses unscoped retrieval path %s", (path) => {
    expect(
      AgentEngineeringRequestSchema.safeParse({
        ...base,
        input: {
          action: "retrieval.start",
          packet: {
            objective: "Find a source",
            ownedArea: "UI",
            knownFiles: [path],
            decisions: [],
            evidenceNeeded: ["origin"],
          },
        },
      }).success,
    ).toBe(false);
  });
  it.each(invalidPaths)("refuses unscoped configuration draft path %s", (path) => {
    expect(
      SelectedConfigurationDraftSchema.safeParse({
        kind: "skill",
        source: "selected-package",
        version: "1",
        files: [{ path, content: "reference" }],
        inventoryComplete: true,
      }).success,
    ).toBe(false);
  });
  it("accepts a selected portable path containing spaces", () => {
    const path = "guides/review notes.md";
    expect(
      SelectedConfigurationDraftSchema.safeParse({
        kind: "skill",
        source: "selected-package",
        version: "1",
        files: [{ path, content: "reference" }],
        inventoryComplete: true,
      }).success,
    ).toBe(true);
    expect(
      AgentEngineeringRequestSchema.safeParse({
        ...base,
        input: {
          action: "retrieval.start",
          packet: {
            objective: "Find selected guidance",
            ownedArea: "UI",
            knownFiles: [path],
            decisions: [],
            evidenceNeeded: ["origin"],
          },
        },
      }).success,
    ).toBe(true);
  });
  it("does not allow source content to escape as an unbounded or unknown response", () => {
    expect(
      AgentEngineeringResponseSchema.safeParse({
        type: "workspace.engineering.response",
        payload: {
          requestId: "request",
          projectId: "project",
          workspaceId: "workspace",
          agentId: "agent",
          cwd: "/project",
          result: {
            action: "context.use",
            planId: "plan",
            selected: [],
            estimatedBytes: 65537,
            text: "x".repeat(65537),
          },
        },
      }).success,
    ).toBe(false);
  });
});
