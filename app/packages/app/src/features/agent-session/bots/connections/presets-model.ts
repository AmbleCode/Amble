import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import type { McpSheetTarget } from "@/features/mcp/mcp-servers";
import { CONNECTION_PRESETS, isPresetUrlValid, type ConnectionPreset } from "./presets";

export type PresetRowStatus = "available" | "added" | "unavailable";

export interface PresetRow {
  preset: ConnectionPreset;
  status: PresetRowStatus;
  /** The saved server that matched by host and path, only for "added". */
  serverName: string | null;
}

/** Host and path decide; a name or a host substring never identifies a saved server. */
export function resolvePresetServer(
  preset: ConnectionPreset,
  servers: readonly McpServerSummary[],
): McpServerSummary | null {
  return (
    servers.find((server) => {
      if (server.transport === "stdio" || !server.url) return false;
      try {
        const url = new URL(server.url);
        return (
          url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          url.hostname === preset.officialHost &&
          preset.paths.includes(url.pathname.replace(/\/+$/, ""))
        );
      } catch {
        return false;
      }
    }) ?? null
  );
}

export function buildPresetRows(
  servers: readonly McpServerSummary[],
  query: string,
  presets: readonly ConnectionPreset[] = CONNECTION_PRESETS,
): PresetRow[] {
  const needle = query.trim().toLowerCase();
  return presets
    .filter(
      (preset) =>
        !needle ||
        preset.name.toLowerCase().includes(needle) ||
        preset.id.includes(needle) ||
        preset.officialHost.includes(needle),
    )
    .map((preset): PresetRow => {
      if (!isPresetUrlValid(preset.url)) return { preset, status: "unavailable", serverName: null };
      const hit = resolvePresetServer(preset, servers);
      return hit
        ? { preset, status: "added", serverName: hit.name }
        : { preset, status: "available", serverName: null };
    });
}

/**
 * Opening the add sheet with this draft saves, enables, signs in and grants nothing. The
 * draft has a name and an address only: no header, no variable, no always-load. Tools the
 * server later reports stay Ask first through the existing registry (ADR-0161).
 */
export function presetAddTarget(
  preset: ConnectionPreset,
  servers: readonly McpServerSummary[],
): McpSheetTarget | null {
  if (!isPresetUrlValid(preset.url)) return null;
  const taken = new Set(servers.map((server) => server.name));
  let name = preset.id;
  let suffix = 2;
  while (taken.has(name)) name = `${preset.id}-${suffix++}`;
  return {
    mode: "add",
    suggestedName: name,
    duplicateOf: {
      name,
      transport: "http",
      url: preset.url,
      host: preset.officialHost,
      command: null,
      alwaysLoad: false,
      envNames: [],
      headerNames: [],
    },
  };
}
