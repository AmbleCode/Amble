import { createHash } from "node:crypto";
import { McpServerRegistrySchema } from "@getpaseo/protocol/mcp-registry";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import type { PluginService } from "../../../server/plugins/index.js";
import type { ConfigurationSnapshot } from "../configuration-preflight/index.js";

export interface ConfigurationPreflightSourcesPorts {
  skills: Pick<OrchestrationSkills, "readCatalogConfiguration">;
  plugins: Pick<PluginService, "inspectInstalledConfiguration">;
  registry(): unknown;
  authorize(projectId?: string): Promise<boolean>;
  project(projectId: string): Promise<SkillCatalogProject | null>;
}
/** Actual selected object owners only. No arbitrary path, fetching, preparation or connection. */
export function createConfigurationPreflightSources(ports: ConfigurationPreflightSourcesPorts) {
  return {
    async readSelected(
      selection: { kind: ConfigurationSnapshot["kind"]; id: string },
      projectId?: string,
    ): Promise<ConfigurationSnapshot> {
      const current = async () => {
        if (!(await ports.authorize(projectId))) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
        return true;
      };
      await current();
      if (selection.kind === "plugin") {
        const value = await ports.plugins.inspectInstalledConfiguration(selection.id, current);
        await current();
        return { ...value, missingCompanions: value.missingCompanions ?? 0 };
      }
      if (selection.kind === "skill") {
        const project = projectId ? await ports.project(projectId) : undefined;
        await current();
        if (projectId && (!project || project.projectId !== projectId))
          throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
        const value = await ports.skills.readCatalogConfiguration(
          selection.id,
          project ?? undefined,
          current,
        );
        await current();
        if (!value) throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
        return {
          kind: "skill",
          source: `catalog:${projectId ?? "computer"}:${value.id}`,
          version: value.packageDigest,
          files: value.files.map(({ path, content }) => ({ path, content })),
          inventoryComplete: value.complete,
          missingCompanions: value.missingCompanions,
        };
      }
      if (selection.kind === "mcp") {
        const parsed = McpServerRegistrySchema.safeParse(ports.registry());
        if (!parsed.success || !Object.hasOwn(parsed.data, selection.id))
          throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
        const entry = parsed.data[selection.id];
        const content = JSON.stringify({ mcpServers: { [selection.id]: entry } });
        await current();
        // Credentials stay only in scanner input. Findings and outgoing protocol never return them.
        return {
          kind: "mcp",
          source: `configured-mcp:${selection.id}`,
          version: createHash("sha256").update(content).digest("hex"),
          files: [{ path: "mcp.json", content }],
          inventoryComplete: true,
          missingCompanions: 0,
        };
      }
      throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE"); // Import review requires its explicit exact draft.
    },
  };
}
