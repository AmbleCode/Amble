import { describe, expect, it, vi } from "vitest";
import {
  canonicalBotToolName,
  LEGACY_BOT_TOOL_NAMES,
  withLegacyBotToolNames,
} from "./legacy-bot-tool-names.js";
import type { PaseoToolCatalog, PaseoToolDefinition } from "./types.js";

function tool(name: string): PaseoToolDefinition {
  return {
    name,
    description: `Does ${name}.`,
    handler: async () => ({ content: [] }),
  };
}

function fakeCatalog(names: string[]) {
  const tools = new Map(names.map((name) => [name, tool(name)] as const));
  const executeTool = vi.fn<PaseoToolCatalog["executeTool"]>(async () => ({ content: [] }));
  const catalog: PaseoToolCatalog = {
    tools,
    getTool: (name) => tools.get(name),
    executeTool,
  };
  return { catalog, executeTool };
}

describe("former Song and Chords tool names", () => {
  it("maps every former name to a distinct current Bots name", () => {
    const current = Object.values(LEGACY_BOT_TOOL_NAMES);
    expect(new Set(current).size).toBe(current.length);
    for (const [former, now] of Object.entries(LEGACY_BOT_TOOL_NAMES)) {
      expect(former).toMatch(/(song|music|chords)/);
      expect(now).toMatch(/bots?/);
      expect(now).not.toMatch(/(song|music|chords)/);
      expect(LEGACY_BOT_TOOL_NAMES[now]).toBeUndefined();
    }
  });

  it("resolves a former name and leaves every other name alone", () => {
    expect(canonicalBotToolName("create_song_agent")).toBe("create_bot");
    expect(canonicalBotToolName("create_bot")).toBe("create_bot");
    expect(canonicalBotToolName("create_agent")).toBe("create_agent");
    expect(canonicalBotToolName("constructor")).toBe("constructor");
    expect(canonicalBotToolName("toString")).toBe("toString");
  });

  it("lists only current names and notes the former name on the tool", () => {
    const { catalog } = fakeCatalog(["create_bot", "list_bots", "create_agent"]);
    const wrapped = withLegacyBotToolNames(catalog);
    expect([...wrapped.tools.keys()]).toEqual(["create_bot", "list_bots", "create_agent"]);
    expect(wrapped.tools.get("create_bot")?.description).toBe(
      "Does create_bot. Formerly create_song_agent.",
    );
    expect(wrapped.tools.get("list_bots")?.description).toContain("Formerly list_song_agents.");
    expect(wrapped.tools.get("create_agent")).toBe(catalog.tools.get("create_agent"));
  });

  it("finds the current tool by a former name", () => {
    const { catalog } = fakeCatalog(["list_bot_assignments"]);
    const wrapped = withLegacyBotToolNames(catalog);
    expect(wrapped.getTool("list_chords_bots")).toBe(wrapped.tools.get("list_bot_assignments"));
    expect(wrapped.getTool("list_bot_assignments")?.name).toBe("list_bot_assignments");
    expect(wrapped.getTool("list_song_agents")).toBeUndefined();
  });

  it("dispatches a former name under the current name so name-keyed gates still apply", async () => {
    const { catalog, executeTool } = fakeCatalog(["handoff_to_bot"]);
    const wrapped = withLegacyBotToolNames(catalog);
    const context = { signal: new AbortController().signal };
    await wrapped.executeTool("handoff_to_chords_bot", { task: "x" }, context);
    expect(executeTool).toHaveBeenCalledWith("handoff_to_bot", { task: "x" }, context);
    expect(executeTool).not.toHaveBeenCalledWith(
      "handoff_to_chords_bot",
      expect.anything(),
      context,
    );
  });

  it("does not grant a tool the caller's catalog lacks", async () => {
    const { catalog, executeTool } = fakeCatalog(["create_agent"]);
    executeTool.mockRejectedValueOnce(new Error("unknown tool"));
    const wrapped = withLegacyBotToolNames(catalog);
    expect(wrapped.getTool("create_song_agent")).toBeUndefined();
    await expect(wrapped.executeTool("create_song_agent", {})).rejects.toThrow("unknown tool");
    expect(executeTool).toHaveBeenCalledWith("create_bot", {}, undefined);
  });
});
