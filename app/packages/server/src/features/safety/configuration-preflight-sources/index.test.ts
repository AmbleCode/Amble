import { expect, test, vi } from "vitest";
import { createConfigurationPreflightSources } from "./index.js";
import { scanSelectedConfiguration } from "../configuration-preflight/index.js";
test("only exact selected registry entry reaches static scanner and credentials never leave result", async () => {
  const source = createConfigurationPreflightSources({
    authorize: async () => true,
    project: async () => null,
    skills: { readCatalogConfiguration: async () => null },
    plugins: {
      inspectInstalledConfiguration: async () => {
        throw Error("unused");
      },
    },
    registry: () => ({
      selected: {
        type: "stdio",
        command: "node",
        args: ["selected.js"],
        env: { OPENAI_API_KEY: "sk-proj-abcdefghijklmnopqrstu" },
      },
      unrelated: { type: "stdio", command: "foreign-script" },
    }),
  });
  const selected = await source.readSelected({ kind: "mcp", id: "selected" });
  expect(selected.files[0].content).not.toContain("foreign-script");
  const result = scanSelectedConfiguration(selected);
  expect(result.findings.map((row) => row.code)).toContain("KNOWN_SECRET");
  expect(JSON.stringify(result)).not.toContain("sk-proj-");
  await expect(source.readSelected({ kind: "mcp", id: "missing" })).rejects.toThrow(
    "CONFIGURATION_PREFLIGHT_UNAVAILABLE",
  );
});
test("actual catalog/package owners receive selected identity and live authorization, denied reads never resolve", async () => {
  let allowed = false;
  const readCatalogConfiguration = vi.fn(async () => ({
    id: "agents:guide",
    revision: "r1",
    files: [{ path: "SKILL.md", content: "Guide", digest: "a".repeat(64) }],
    complete: false,
    missingCompanions: 1,
    packageDigest: "b".repeat(64),
  }));
  const inspectInstalledConfiguration = vi.fn(async () => ({
    kind: "plugin" as const,
    source: "installed",
    version: "r1",
    files: [],
    inventoryComplete: false,
  }));
  const source = createConfigurationPreflightSources({
    authorize: async () => allowed,
    project: async () => ({
      projectId: "project",
      projectName: "Project",
      rootPath: "/registered",
    }),
    skills: { readCatalogConfiguration },
    plugins: { inspectInstalledConfiguration },
    registry: () => ({}),
  });
  await expect(
    source.readSelected({ kind: "skill", id: "agents:guide" }, "project"),
  ).rejects.toThrow("CONFIGURATION_PREFLIGHT_DENIED");
  expect(readCatalogConfiguration).not.toHaveBeenCalled();
  allowed = true;
  expect(
    (await source.readSelected({ kind: "skill", id: "agents:guide" }, "project")).inventoryComplete,
  ).toBe(false);
  expect(readCatalogConfiguration).toHaveBeenCalledWith(
    "agents:guide",
    expect.objectContaining({ projectId: "project" }),
    expect.any(Function),
  );
  await source.readSelected({ kind: "plugin", id: "installed-plugin" });
  expect(inspectInstalledConfiguration).toHaveBeenCalledWith(
    "installed-plugin",
    expect.any(Function),
  );
});
