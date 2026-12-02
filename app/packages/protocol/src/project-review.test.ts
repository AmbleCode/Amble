import { expect, test } from "vitest";
import {
  ReviewPresetSchema,
  ReviewSourcePathSchema,
  ProjectReviewRequestSchema,
} from "./project-review.js";
const preset = {
  id: "review",
  version: 1,
  title: "Review",
  instructions: "Check the project",
  instructionFiles: ["AGENTS.md"],
  documents: [],
  decisions: [],
  checks: [{ kind: "lint", scriptName: "lint" }],
};
test("bounded review preset is versioned and rejects unsafe paths or executable payloads", () => {
  expect(ReviewPresetSchema.safeParse(preset).success).toBe(true);
  for (const file of [
    "../AGENTS.md",
    "/etc/passwd",
    "docs/../rules.md",
    ".env",
    "docs/private-key.md",
    "node_modules/rules.md",
    "docs/run.sh",
    "C:/rules.md",
  ])
    expect(ReviewSourcePathSchema.safeParse(file).success).toBe(false);
  expect(
    ReviewPresetSchema.safeParse({ ...preset, checks: [{ kind: "lint", scriptName: "lint; rm" }] })
      .success,
  ).toBe(false);
  expect(
    ReviewPresetSchema.safeParse({ ...preset, checks: [preset.checks[0], preset.checks[0]] })
      .success,
  ).toBe(false);
});
test("request requires exact workspace/directory and source is limited to qualified base or worktree", () => {
  const request = {
    type: "workspace.project_review.request",
    requestId: "request",
    workspaceId: "workspace",
    cwd: "project",
    input: { action: "load", source: "base" },
  };
  expect(ProjectReviewRequestSchema.safeParse(request).success).toBe(true);
  expect(
    ProjectReviewRequestSchema.safeParse({
      ...request,
      input: { action: "load", source: "feature-branch" },
    }).success,
  ).toBe(false);
  expect(ProjectReviewRequestSchema.safeParse({ ...request, workspaceId: "" }).success).toBe(false);
});
