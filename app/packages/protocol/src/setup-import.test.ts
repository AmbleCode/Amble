import { expect, test } from "vitest";
import { SetupImportRequestSchema, SetupImportApplyRequestSchema } from "./setup-import.js";

const request = {
  projectId: "project-1",
  kind: "skill",
  namespace: "review",
  target: "agents",
  source: "Selected local files",
  files: [
    {
      path: "SKILL.md",
      content: "---\nname: review\ndescription: Review changes\n---\nReview carefully.",
    },
  ],
};
test("accepts bounded reviewed packages and refuses unknown fields", () => {
  expect(SetupImportRequestSchema.safeParse(request).success).toBe(true);
  expect(SetupImportRequestSchema.safeParse({ ...request, credentials: "secret" }).success).toBe(
    false,
  );
  expect(SetupImportRequestSchema.safeParse({ ...request, kind: "mcp-reference" }).success).toBe(
    true,
  );
});
test("bounds actual UTF-8 bytes instead of accepting oversized multibyte files", () => {
  expect(
    SetupImportRequestSchema.safeParse({
      ...request,
      files: [{ path: "SKILL.md", content: "界".repeat(50_000) }],
    }).success,
  ).toBe(false);
  const files = Array.from({ length: 5 }, (_, i) => ({
    path: `reference-${i}.md`,
    content: "a".repeat(128 * 1024),
  }));
  expect(SetupImportRequestSchema.safeParse({ ...request, files }).success).toBe(false);
});
test("accepts unique native install targets for one reviewed skill", () => {
  expect(
    SetupImportRequestSchema.safeParse({ ...request, targets: ["agents", "claude"] }).success,
  ).toBe(true);
  expect(
    SetupImportRequestSchema.safeParse({ ...request, targets: ["agents", "agents"] }).success,
  ).toBe(false);
  expect(SetupImportRequestSchema.safeParse({ ...request, targets: [] }).success).toBe(false);
  expect(
    SetupImportRequestSchema.safeParse({ ...request, targets: ["agents", "unknown"] }).success,
  ).toBe(false);
});
test("apply requires an exact reviewed revision and bounded namespace", () => {
  const apply = {
    type: "agent.skills.import.apply.request",
    requestId: "request-1",
    request,
    expectedRevision: "a".repeat(64),
  };
  expect(SetupImportApplyRequestSchema.safeParse(apply).success).toBe(true);
  expect(
    SetupImportApplyRequestSchema.safeParse({ ...apply, expectedRevision: "old" }).success,
  ).toBe(false);
  expect(
    SetupImportRequestSchema.safeParse({ ...request, namespace: "../another-project" }).success,
  ).toBe(false);
});
