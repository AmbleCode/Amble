import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createPaseoToolCatalog,
  type PaseoToolHostDependencies,
} from "../../../server/agent/tools/paseo-tools.js";
import type { AgentWorkflowAccess } from "../agent-workflow-discovery/authority.js";
import { createArtifactsService } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let root: string;
let cwd: string;

beforeEach(() => {
  root = createTempDirSync("artifact-tool-deletion-", { cleanup: "manual" });
  cwd = join(root, "work");
  mkdirSync(cwd);
});
afterEach(() => removeTempDirSync(root));

function catalog() {
  const access: AgentWorkflowAccess = {
    agentId: "agent",
    workspaceId: "w",
    projectId: "p",
    cwd,
    scopeId: "s",
    authorize: async () => true,
  };
  const service = createArtifactsService({ hostHome: join(root, "home") });
  return {
    service,
    tools: createPaseoToolCatalog({
      callerAgentId: "agent",
      agentManager: {
        getAgent: () => ({ id: "agent", workspaceId: "w", labels: {} }),
        getPluginTools: () => [],
      },
      agentStorage: {},
      providerSnapshotManager: {},
      logger: createTestLogger(),
      artifacts: { service, resolveAccess: async () => access },
    } as unknown as PaseoToolHostDependencies),
  };
}

const authority = {
  assertDeveloper: () => undefined,
  assertCurrent: () => undefined,
};

test("republishing a deleted artifact reports it as removed and later turns continue", async () => {
  const { service, tools } = catalog();
  writeFileSync(join(cwd, "page.html"), "<p>one</p>");
  const first = await tools.executeTool("publish_artifact", {
    path: "page.html",
    title: "Page",
    kind: "html",
  });
  const { id } = first.structuredContent as { id: string };
  expect(
    await service.handle(
      { requestId: "delete-1", action: { op: "delete", artifactId: id } },
      authority,
    ),
  ).toMatchObject({ kind: "deleted", artifactId: id });

  writeFileSync(join(cwd, "page.html"), "<p>two</p>");
  const afterDelete = await tools.executeTool("publish_artifact", {
    path: "page.html",
    title: "Page",
    kind: "html",
    artifactId: id,
  });
  expect(afterDelete.isError).toBeUndefined();
  expect(afterDelete.structuredContent).toMatchObject({
    removed: true,
    code: "ARTIFACTS_NOT_FOUND",
    message: "This artifact is no longer available.",
  });
  expect(afterDelete.content.map((part) => part.text).join(" ")).toContain("no longer available");

  const later = await tools.executeTool("publish_artifact", {
    path: "page.html",
    title: "Page again",
    kind: "html",
  });
  expect(later.isError).toBeUndefined();
  expect(later.structuredContent).toMatchObject({ title: "Page again", version: 1 });
});

test("publishing a file deleted on disk reports it as removed, not an error", async () => {
  const { tools } = catalog();
  const file = join(cwd, "gone.md");
  writeFileSync(file, "# soon gone");
  rmSync(file);
  const result = await tools.executeTool("publish_artifact", {
    path: "gone.md",
    title: "Gone",
    kind: "markdown",
  });
  expect(result.isError).toBeUndefined();
  expect(result.structuredContent).toMatchObject({
    removed: true,
    code: "ARTIFACT_FILE_MISSING",
    message: "This file is no longer available.",
  });

  writeFileSync(join(cwd, "fresh.md"), "# fresh");
  const later = await tools.executeTool("publish_artifact", {
    path: "fresh.md",
    title: "Fresh",
    kind: "markdown",
  });
  expect(later.isError).toBeUndefined();
  expect(later.structuredContent).toMatchObject({ title: "Fresh", version: 1 });
});
