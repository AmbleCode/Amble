import { afterEach, describe, expect, test, vi } from "vitest";
import { registerCodeIntelligenceToolsInScope } from "../../../../features/agent-tools/code-intelligence/index.js";
import { registerBotsPageToolsInScope } from "../../../../features/agent-session/bots/pages/index.js";
import { registerBotsKnowledgeToolsInScope } from "../../../../features/agent-session/bots/knowledge/index.js";
import { registerBotsConnectionToolsInScope } from "../../../../features/agent-session/bots/connections/index.js";
import { registerBotsResponsibilityToolsInScope } from "../../../../features/agent-session/bots/responsibilities/index.js";
import { registerBotsLearningToolsInScope } from "../../../../features/agent-session/bots/learning/index.js";
import { registerBotsComputerToolsInScope } from "../../../../features/agent-session/bots/computer-actions/index.js";
import { registerBotsResearchToolsInScope } from "../../../../features/agent-session/bots/research/index.js";
import * as publicPages from "../../../../integrations/public-pages/index.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { asInternals } from "../../../test-utils/class-mocks.js";
import { serializePaseoToolInputParameters } from "../../tools/paseo-tool-serialization.js";
import type { PaseoToolCatalog, PaseoToolDefinition } from "../../tools/types.js";
import { OpenCodeBridge } from "./bridge.js";

interface Scope {
  callerAgentId?: string;
  agentSchemas?: boolean;
  voiceOnly?: boolean;
}
type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler">,
  handler: PaseoToolDefinition["handler"],
) => void;
type PortOf<Registrar extends (...args: never[]) => unknown> = NonNullable<
  Parameters<Registrar>[1]
>;

const expectedNames = [
  "code_intelligence",
  "list_authorized_spaces",
  "list_space_pages",
  "read_space_page",
  "create_space_page",
  "edit_space_page",
  "review_space_page",
  "get_space_page_review",
  "record_bot_research",
  "read_bot_knowledge",
  "read_bot_research",
  "recall_bot_memories",
  "propose_bot_learning",
  "read_bot_learning_evidence",
  "list_bot_connections",
  "list_bot_connection_tools",
  "describe_bot_connection_tool",
  "prepare_bot_connection_action",
  "run_bot_connection_action",
  "get_bot_connection_action",
  "prepare_bot_connection_resource",
  "get_bot_monitor_effect_state",
  "list_bot_responsibilities",
  "create_bot_responsibility",
  "check_bot_responsibility_sources",
  "report_bot_responsibility",
  "schedule_bot_responsibility_wake",
  "copilotkit_load_skill",
  "copilotkit_read_skill_file",
  "music_browser_navigate",
  "music_browser_read",
  "music_browser_snapshot",
  "music_browser_screenshot",
  "music_browser_click",
  "music_browser_type",
  "music_browser_key",
  "music_browser_scroll",
  "read_bot_public_sources",
  "search_bot_public_sources",
].sort();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fixture() {
  const calls: Array<{ name: string; call: ReturnType<typeof vi.fn> }> = [];
  function forbidden(name: string) {
    const call = vi.fn(() => {
      throw new Error(`Unexpected inert fixture operation: ${name}`);
    });
    calls.push({ name, call });
    return call;
  }
  const knowledge = {
    resolveAccess: forbidden("knowledge.resolveAccess"),
    service: {
      execute: forbidden("knowledge.execute"),
      readLearningEvidence: forbidden("knowledge.readLearningEvidence"),
    },
  };
  const topicSearch = {
    configuration: forbidden("research.configuration"),
    configurationCurrent: forbidden("research.configurationCurrent"),
    beginOperation: forbidden("research.beginOperation"),
    search: forbidden("research.search"),
  };
  const ports = {
    code: {
      resolveAccess: forbidden("code.resolveAccess"),
      service: { inspect: forbidden("code.inspect") },
    } as unknown as PortOf<typeof registerCodeIntelligenceToolsInScope>,
    pages: {
      resolveAccess: forbidden("pages.resolveAccess"),
      service: {
        defaultSpace: forbidden("pages.defaultSpace"),
        execute: forbidden("pages.execute"),
        waitForReview: forbidden("pages.waitForReview"),
      },
    } as unknown as PortOf<typeof registerBotsPageToolsInScope>,
    knowledge: knowledge as unknown as PortOf<typeof registerBotsKnowledgeToolsInScope>,
    connections: {
      resolveAccess: forbidden("connections.resolveAccess"),
      service: {
        agentTarget: forbidden("connections.agentTarget"),
        execute: forbidden("connections.execute"),
        assertDelivery: forbidden("connections.assertDelivery"),
        monitorEffectState: forbidden("connections.monitorEffectState"),
      },
    } as unknown as PortOf<typeof registerBotsConnectionToolsInScope>,
    responsibilities: {
      resolveAccess: forbidden("responsibilities.resolveAccess"),
      service: {
        executeSelf: forbidden("responsibilities.executeSelf"),
        checkSourceRule: forbidden("responsibilities.checkSourceRule"),
        report: forbidden("responsibilities.report"),
        requestNextWake: forbidden("responsibilities.requestNextWake"),
        assertSelfDelivery: forbidden("responsibilities.assertSelfDelivery"),
      },
    } as unknown as PortOf<typeof registerBotsResponsibilityToolsInScope>,
    learning: {
      knowledge,
      service: { execute: forbidden("learning.execute") },
      assertSnapshotCurrent: forbidden("learning.assertSnapshotCurrent"),
    } as unknown as PortOf<typeof registerBotsLearningToolsInScope>,
    computer: {
      resolve: forbidden("computer.resolve"),
      isSpecialist: forbidden("computer.isSpecialist"),
      service: { action: forbidden("computer.action") },
    } as unknown as PortOf<typeof registerBotsComputerToolsInScope>,
    research: {
      knowledge,
      topicSearch,
      readPage: forbidden("research.readPage"),
    } as unknown as PortOf<typeof registerBotsResearchToolsInScope>,
  };
  function catalog(
    scope: Scope,
    options: { noPorts?: boolean; topicSearch?: boolean; defaultReader?: boolean } = {},
  ): PaseoToolCatalog {
    const tools = new Map<string, PaseoToolDefinition>();
    const register: Register = (name, config, handler) => {
      expect(tools.has(name)).toBe(false);
      tools.set(name, { name, ...config, handler });
    };
    const research = {
      ...ports.research,
      ...(options.topicSearch === false ? { topicSearch: undefined } : {}),
      ...(options.defaultReader ? { readPage: undefined } : {}),
    };
    registerCodeIntelligenceToolsInScope(scope, options.noPorts ? undefined : ports.code, register);
    registerBotsPageToolsInScope(scope, options.noPorts ? undefined : ports.pages, register);
    registerBotsKnowledgeToolsInScope(
      scope,
      options.noPorts ? undefined : ports.knowledge,
      register,
    );
    registerBotsConnectionToolsInScope(
      scope,
      options.noPorts ? undefined : ports.connections,
      register,
    );
    registerBotsResponsibilityToolsInScope(
      scope,
      options.noPorts ? undefined : ports.responsibilities,
      register,
    );
    registerBotsLearningToolsInScope(scope, options.noPorts ? undefined : ports.learning, register);
    registerBotsComputerToolsInScope(scope, options.noPorts ? undefined : ports.computer, register);
    registerBotsResearchToolsInScope(scope, options.noPorts ? undefined : research, register);
    return {
      tools,
      getTool: (name) => tools.get(name),
      async executeTool(name, input, context) {
        const tool = tools.get(name);
        if (!tool) throw new Error("Unknown inert fixture tool");
        return tool.handler(input, context ?? {});
      },
    };
  }
  return {
    catalog,
    noCalls() {
      for (const { name, call } of calls) expect(call, name).not.toHaveBeenCalled();
    },
  };
}

function denialFor(name: string) {
  if (name === "code_intelligence") return "CODE_INTELLIGENCE_DENIED";
  if (name.includes("space")) return "SONG_PAGES_DENIED";
  if (name.includes("connection") || name === "get_bot_monitor_effect_state")
    return "SONG_CONNECTIONS_DENIED";
  if (name.includes("bot_responsibilit")) return "SONG_RESPONSIBILITY_DENIED";
  if (name.startsWith("copilotkit_")) return "SONG_LEARNING_DENIED";
  if (name.startsWith("music_browser_")) return "SONG_COMPUTER_DENIED";
  if (name.endsWith("public_sources")) return "SONG_RESEARCH_DENIED";
  return "SONG_KNOWLEDGE_DENIED";
}

function manifest(catalog: PaseoToolCatalog) {
  const bridge = new OpenCodeBridge({
    paseoHome: "unused-inert-manifest",
    logger: createTestLogger(),
  });
  bridge.setManifestCatalog(catalog);
  // Do not start the bridge: serialization owns no listener, provider or file.
  return asInternals<{ serializeManifest(): Array<{ name: string; inputSchema: unknown }> }>(
    bridge,
  ).serializeManifest();
}

describe("conditional tools in the OpenCode process manifest", () => {
  test("explicit schema metadata matches bound schemas without resolving caller identity", () => {
    const f = fixture();
    const bound = f.catalog({ callerAgentId: "actual-agent" });
    const schemas = f.catalog({ agentSchemas: true });
    expect([...bound.tools.keys()].sort()).toEqual(expectedNames);
    expect([...schemas.tools.keys()].sort()).toEqual(expectedNames);
    for (const name of expectedNames) {
      expect(serializePaseoToolInputParameters(schemas.getTool(name)!)).toEqual(
        serializePaseoToolInputParameters(bound.getTool(name)!),
      );
    }
    expect(
      manifest(schemas)
        .map((tool) => tool.name)
        .sort(),
    ).toEqual(expectedNames);
    f.noCalls();
  });

  test("public, missing-port and voice catalogs keep their existing omissions", () => {
    const f = fixture();
    for (const catalog of [
      f.catalog({}),
      f.catalog({ agentSchemas: false }),
      f.catalog({ agentSchemas: true }, { noPorts: true }),
      f.catalog({ agentSchemas: true, voiceOnly: true }),
      f.catalog({ callerAgentId: "actual-agent", agentSchemas: true, voiceOnly: true }),
    ])
      expect([...catalog.tools.keys()]).toEqual([]);
    const noSearch = f.catalog({ agentSchemas: true }, { topicSearch: false });
    expect([...noSearch.tools.keys()].sort()).toEqual(
      expectedNames.filter((name) => name !== "search_bot_public_sources"),
    );
    f.noCalls();
  });

  test("every unbound metadata handler denies before resolver, service, lease, network or timer", async () => {
    const f = fixture();
    const readerFactory = vi.spyOn(publicPages, "createPublicPageReader");
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const schemas = f.catalog({ agentSchemas: true }, { defaultReader: true });
    expect([...schemas.tools.keys()].sort()).toEqual(expectedNames);
    for (const [name, tool] of schemas.tools) {
      // Invalid direct input also proves identity denial precedes feature parsing.
      const code = denialFor(name);
      const hint = name.startsWith("music_browser_")
        ? "Bots only: this tool requires an explicit browser grant for this Bot. To control apps on this computer, use the desktop_* tools (a separate host setting: Settings > Computers > this computer > Amble Tools > Computer use)."
        : undefined;
      const denied = {
        content: [{ type: "text", text: hint ? `${code}: ${hint}` : code }],
        isError: true,
      };
      // Responsibilities retain their existing error shape. Other registrars
      // retain structuredContent; neither may call an inert port before denial.
      expect(await tool.handler(null, {}), name).toEqual(
        name.includes("bot_responsibilit")
          ? denied
          : { ...denied, structuredContent: { code, ...(hint ? { hint } : {}) } },
      );
    }
    expect(readerFactory).not.toHaveBeenCalled();
    expect(timeout).not.toHaveBeenCalled();
    f.noCalls();
  });

  test("native and compact v1 plugins retain manifest schemas and current-session intersection", async () => {
    const f = fixture();
    const tools = manifest(f.catalog({ agentSchemas: true }));
    let allowed = expectedNames;
    const fetch = vi.fn(async (input: URL | string) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/tools")) return Response.json({ tools });
      if (url.pathname.endsWith("/context")) return Response.json({ env: {}, tools: allowed });
      throw new Error("Manifest inspection must not execute a tool");
    });
    vi.stubGlobal("fetch", fetch);
    const { default: plugin } = (await import(
      new URL("./bridge-plugin.mjs", import.meta.url).href
    )) as {
      default(
        input: unknown,
        options: { baseUrl: string; token: string; compactTools?: boolean },
      ): Promise<{
        tool: Record<
          string,
          { execute(input: unknown, context: unknown): Promise<{ output: string }> }
        >;
      }>;
    };
    const client = {
      session: {
        get: vi.fn(() => {
          throw new Error("No parent lookup is needed");
        }),
      },
    };
    const options = { baseUrl: "http://inert.invalid", token: "inert-token" };
    const native = await plugin({ client }, options);
    expect(Object.keys(native.tool).sort()).toEqual(
      expectedNames.map((name) => `amble_${name}`).sort(),
    );
    const compact = await plugin({ client }, { ...options, compactTools: true });
    expect(Object.keys(compact.tool).sort()).toEqual(["amble_call", "amble_tools"]);
    for (const definition of tools) {
      const result = await compact.tool.amble_tools!.execute(
        { name: definition.name },
        { sessionID: "inert-session" },
      );
      expect(JSON.parse(result.output)).toEqual(definition);
    }
    allowed = expectedNames.filter((name) => name !== "code_intelligence");
    await expect(
      compact.tool.amble_tools!.execute(
        { name: "code_intelligence" },
        { sessionID: "inert-session" },
      ),
    ).rejects.toThrow("Unknown or unavailable Amble tool");
    expect(client.session.get).not.toHaveBeenCalled();
    f.noCalls();
  });

  test("v2 native registration and context filtering preserve the same conditional schema boundary", async () => {
    const f = fixture();
    const tools = manifest(f.catalog({ agentSchemas: true }));
    const allowedNames = expectedNames.filter((name) => name !== "code_intelligence");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | string) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/tools")) return Response.json({ tools });
        if (url.pathname.endsWith("/context"))
          return Response.json({ env: {}, tools: allowedNames });
        throw new Error("Manifest inspection must not execute a tool");
      }),
    );
    const shared = await setupSharedPlugin("conditional");
    try {
      await shared.bind("inert-session");
      expect(
        [...shared.registered.keys()]
          .filter((name) => name !== "amble_structured_output")
          .filter((name) => name !== "amble_tools" && name !== "amble_call")
          .sort(),
      ).toEqual(expectedNames.map((name) => `amble_${name}`).sort());
      const input: SharedContextInput = {
        sessionID: "inert-session",
        tools: Object.fromEntries(shared.registered),
        system: [],
      };
      for (const hook of shared.hooks) await hook(input);
      expect(Object.keys(input.tools).sort()).toEqual(
        allowedNames.map((name) => `amble_${name}`).sort(),
      );
      f.noCalls();
    } finally {
      await shared.dispose();
    }
  });

  test("v1 keeps individual schemas up to the provider tool cap and compacts above it", async () => {
    const { default: plugin } = (await import(
      new URL("./bridge-plugin.mjs", import.meta.url).href
    )) as {
      default(
        input: unknown,
        options: { baseUrl: string; token: string; compactTools?: boolean },
      ): Promise<{ tool: Record<string, unknown> }>;
    };
    const register = async (count: number) => {
      const tools = Array.from({ length: count }, (_, index) => ({
        name: `fixture_${index}`,
        title: `Fixture ${index}`,
        description: "Fixture tool",
        inputSchema: { type: "object", properties: {} },
      }));
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ tools })),
      );
      const result = await plugin(
        { client: {} },
        { baseUrl: "http://inert.invalid", token: "inert-token" },
      );
      return Object.keys(result.tool).sort();
    };
    expect(await register(96)).toHaveLength(96);
    expect(await register(97)).toEqual(["amble_call", "amble_tools"]);
  });

  test("v2 keeps individual schemas up to the provider tool cap and compacts above it", async () => {
    const present = async (count: number) => {
      const tools = Array.from({ length: count }, (_, index) => ({
        name: `fixture_${index}`,
        title: `Fixture ${index}`,
        description: "Fixture tool",
        inputSchema: { type: "object", properties: {} },
      }));
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: URL | string) => {
          const url = new URL(String(input));
          if (url.pathname.endsWith("/context"))
            return Response.json({ env: {}, tools: tools.map((tool) => tool.name) });
          return Response.json({ tools });
        }),
      );
      const shared = await setupSharedPlugin(`cap-${count}`);
      try {
        await shared.bind("inert-session");
        const input: SharedContextInput = {
          sessionID: "inert-session",
          tools: Object.fromEntries(shared.registered),
          system: [],
        };
        for (const hook of shared.hooks) await hook(input);
        return Object.keys(input.tools)
          .filter((name) => name !== "amble_structured_output")
          .sort();
      } finally {
        await shared.dispose();
      }
    };
    expect(await present(96)).toHaveLength(96);
    expect(await present(97)).toEqual(["amble_call", "amble_tools"]);
  });
});

interface SharedRegisteredTool {
  name: string;
  input: unknown;
}
interface SharedContextInput {
  sessionID: string;
  tools: Record<string, SharedRegisteredTool>;
  system: unknown[];
}
// Drives the shared plugin the way OpenCode and the Amble daemon do: setup once per
// location, then bind each session over the plugin's RPC channel.
async function setupSharedPlugin(location: string) {
  const registered = new Map<string, SharedRegisteredTool>();
  const hooks: Array<(input: SharedContextInput) => Promise<void>> = [];
  let bindSession!: (input: Record<string, unknown>) => Promise<unknown>;
  const { default: plugin } = (await import(
    new URL("./v2/bridge-plugin.mjs", import.meta.url).href
  )) as { default: { setup(context: unknown): Promise<() => Promise<void>> } };
  const dispose = await plugin.setup({
    options: {},
    location: { directory: `inert-location-${location}-${Math.random()}` },
    permission: { assert: async () => undefined },
    rpc: {
      async register(_definition: unknown, handlers: { bind: typeof bindSession }) {
        bindSession = handlers.bind;
        return { async dispose() {} };
      },
    },
    tool: {
      async transform(transform: (editor: { add(tool: SharedRegisteredTool): void }) => void) {
        transform({ add: (tool) => void registered.set(tool.name, tool) });
        return { async dispose() {} };
      },
    },
    session: {
      async context() {
        return [];
      },
      async get() {
        throw new Error("No parent lookup is needed");
      },
      async hook(_event: string, handler: (input: SharedContextInput) => Promise<void>) {
        hooks.push(handler);
        return { async dispose() {} };
      },
    },
  });
  return {
    registered,
    hooks,
    dispose,
    bind: (sessionID: string, presentation: { compactTools?: boolean } = {}) =>
      bindSession({
        sessionID,
        baseUrl: "http://inert.invalid",
        token: "inert-token",
        ...presentation,
      }),
  };
}
