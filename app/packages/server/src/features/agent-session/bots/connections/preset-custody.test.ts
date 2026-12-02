import { describe, expect, it, vi } from "vitest";
import { registerBotsConnectionToolsInScope } from "./tools.js";

// Stage 7 (ADR-0161): a Bot can never add, edit or pre-fill a server, and no tool takes an
// address or a credential. Presets are Owner-side data; the agent path stays the mediated gateway.
function collect() {
  const tools = new Map<
    string,
    { inputSchema?: { safeParse(v: unknown): { success: boolean } } }
  >();
  const handlers = new Map<string, (raw: unknown, context: unknown) => Promise<unknown>>();
  const service = {} as never;
  const port = { service, resolveAccess: vi.fn(async () => null) };
  registerBotsConnectionToolsInScope(
    { callerAgentId: "agent-1" },
    port,
    (name, config, handler) => {
      tools.set(name, config as never);
      handlers.set(name, handler as never);
    },
  );
  return { tools, handlers, port };
}

describe("agent tools cannot add a connection or carry a credential", () => {
  it("registers no tool that adds, saves or pre-fills a server or preset", () => {
    const { tools } = collect();
    expect(tools.size).toBeGreaterThan(0);
    for (const name of tools.keys()) {
      expect(name, name).not.toMatch(
        /preset|register|add_(server|connection)|save|oauth|mcp_server|token|credential/i,
      );
    }
  });

  it("registers nothing for a caller-less, voice-only or port-less scope", () => {
    const none: string[] = [];
    const register = (name: string) => none.push(name);
    registerBotsConnectionToolsInScope({}, collect().port, register);
    registerBotsConnectionToolsInScope(
      { callerAgentId: "a", voiceOnly: true },
      collect().port,
      register,
    );
    registerBotsConnectionToolsInScope({ callerAgentId: "a" }, undefined, register);
    expect(none).toEqual([]);
  });

  it("rejects an address, header, token or server definition in any tool input", () => {
    const { tools } = collect();
    const smuggled = [
      { url: "https://mcp.notion.com/mcp" },
      { serverUrl: "https://mcp.notion.com/mcp" },
      { headers: { Authorization: "Bearer x" } },
      { token: "x" },
      { apiKey: "x" },
      { preset: "notion" },
      { servers: { notion: { type: "http", url: "https://mcp.notion.com/mcp" } } },
    ];
    for (const [name, config] of tools) {
      for (const extra of smuggled) {
        const base =
          name === "list_bot_connections" || name === "get_bot_monitor_effect_state" ? {} : null;
        // A strict object refuses unknown keys even when the rest of the input is valid.
        const input = base ? { ...base, ...extra } : { serverName: "a", toolName: "b", ...extra };
        expect(
          config.inputSchema?.safeParse(input).success,
          `${name} ${Object.keys(extra)[0]}`,
        ).toBe(false);
      }
    }
  });

  it("denies every tool when the host resolves no agent identity, and never reads one from input", async () => {
    const { handlers, port } = collect();
    for (const [name, handler] of handlers) {
      const reply = (await handler(
        { owner: "owner-1", ownerId: "owner-1", actor: "owner" },
        {},
      )) as {
        isError?: boolean;
        structuredContent?: { code?: string };
      };
      expect(reply.isError, name).toBe(true);
      expect(reply.structuredContent?.code, name).toMatch(/^SONG_CONNECTIONS_(DENIED|INVALID)$/);
    }
    // A valid request reaches the host's own identity resolution, which says no.
    const reply = (await handlers.get("list_bot_connections")!({}, {})) as {
      structuredContent?: { code?: string };
    };
    expect(reply.structuredContent?.code).toBe("SONG_CONNECTIONS_DENIED");
    expect(port.resolveAccess).toHaveBeenCalledWith("agent-1");
  });
});
