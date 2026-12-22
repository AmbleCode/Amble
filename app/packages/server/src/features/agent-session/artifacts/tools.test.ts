import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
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
let outside: string;

beforeEach(() => {
  root = createTempDirSync("artifact-tool-", { cleanup: "manual" });
  cwd = join(root, "work");
  outside = join(root, "outside");
  mkdirSync(cwd);
  mkdirSync(outside);
});
afterEach(() => removeTempDirSync(root));

function catalog(withService = true, allowed = true) {
  const access: AgentWorkflowAccess = {
    agentId: "agent",
    workspaceId: "w",
    projectId: "p",
    cwd,
    scopeId: "s",
    authorize: async () => allowed,
  };
  return createPaseoToolCatalog({
    callerAgentId: "agent",
    agentManager: {
      getAgent: () => ({ id: "agent", workspaceId: "w", labels: {} }),
      getPluginTools: () => [],
    },
    agentStorage: {},
    providerSnapshotManager: {},
    logger: createTestLogger(),
    ...(withService
      ? {
          artifacts: {
            service: createArtifactsService({ hostHome: join(root, "home") }),
            resolveAccess: async () => access,
          },
        }
      : {}),
  } as unknown as PaseoToolHostDependencies);
}

test("publishes a file inside cwd and returns id, title, kind and version", async () => {
  writeFileSync(join(cwd, "plan.md"), "# Plan\n");
  const result = await catalog().executeTool("publish_artifact", {
    path: "plan.md",
    title: "Plan",
    kind: "markdown",
  });
  expect(result.structuredContent).toMatchObject({ title: "Plan", kind: "markdown", version: 1 });
  expect(typeof (result.structuredContent as { id: string }).id).toBe("string");
});

test("rejects a path outside cwd, including through a symlink", async () => {
  writeFileSync(join(outside, "secret.md"), "x");
  const tools = catalog();
  await expect(
    tools.executeTool("publish_artifact", {
      path: "../../outside/secret.md",
      title: "t",
      kind: "markdown",
    }),
  ).rejects.toThrow("ARTIFACTS_INVALID");
  symlinkSync(outside, join(cwd, "link"), "junction");
  await expect(
    tools.executeTool("publish_artifact", { path: "link/secret.md", title: "t", kind: "markdown" }),
  ).rejects.toThrow("ARTIFACTS_INVALID");
});

test("rejects a file over 2 MiB", async () => {
  writeFileSync(join(cwd, "big.html"), Buffer.alloc(2 * 1024 * 1024 + 1, "a"));
  await expect(
    catalog().executeTool("publish_artifact", { path: "big.html", title: "t", kind: "html" }),
  ).rejects.toThrow("larger than 2 MiB");
});

test("a lost authority is denied by the service, not bypassed", async () => {
  writeFileSync(join(cwd, "a.md"), "a");
  const result = await catalog(true, false).executeTool("publish_artifact", {
    path: "a.md",
    title: "t",
    kind: "markdown",
  });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({ code: "ARTIFACTS_DENIED" });
});

test("without the service the tool is not offered", () => {
  expect(catalog(false).getTool("publish_artifact")).toBeUndefined();
  expect(catalog(true).getTool("publish_artifact")).toBeDefined();
});

test("adds a version to an item it published before", async () => {
  const tools = catalog();
  writeFileSync(join(cwd, "page.html"), "<p>one</p>");
  const first = await tools.executeTool("publish_artifact", {
    path: "page.html",
    title: "Page",
    kind: "html",
  });
  const { id } = first.structuredContent as { id: string };
  writeFileSync(join(cwd, "page.html"), "<p>two</p>");
  const second = await tools.executeTool("publish_artifact", {
    path: "page.html",
    title: "Page",
    kind: "html",
    artifactId: id,
  });
  expect(second.structuredContent).toMatchObject({ id, version: 2 });
});
