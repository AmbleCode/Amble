import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { OpenCodeBridge } from "./bridge.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import {
  PaseoToolInputError,
  type PaseoToolCatalog,
  type PaseoToolDefinition,
} from "../../tools/types.js";
import { buildProviderRegistry } from "../../provider-registry.js";
import { remoteProviderId } from "../../../../features/models/remote-models/settings.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanups.splice(0)) await close();
});
async function setup() {
  const home = await mkdtemp(path.join(tmpdir(), "amble-compact-tools-"));
  const handler = vi.fn(async (input: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(input) }],
  }));
  type FixtureTool = PaseoToolDefinition & { inputSchema: z.ZodRawShape };
  const definitions: FixtureTool[] = Array.from({ length: 45 }, (_, i) => ({
    name: ["create_agents", "list_models"][i] ?? `fixture_${i}`,
    description: "Permitted Amble operation",
    inputSchema: { value: z.string() },
    handler,
  }));
  const full = new Map(definitions.map((d) => [d.name, d]));
  const allowed = new Map(full);
  allowed.delete("fixture_44");
  const catalog = (tools: Map<string, FixtureTool>): PaseoToolCatalog => ({
    tools,
    getTool: (name) => tools.get(name),
    executeTool: async (name, input) => {
      const tool = tools.get(name);
      if (!tool) throw new Error("unavailable");
      const parsed = z.object(tool.inputSchema).strict().safeParse(input);
      // The real catalog reports invalid arguments as a tool-input error.
      if (!parsed.success) throw new PaseoToolInputError("Invalid tool input", parsed.error.issues);
      return tool.handler(parsed.data, {});
    },
  });
  const bridge = new OpenCodeBridge({ paseoHome: home, logger: createTestLogger() });
  await bridge.start();
  bridge.setManifestCatalogFactory(() => catalog(full));
  let release = bridge.bindSession({ sessionId: "native", env: {}, tools: catalog(allowed) });
  cleanups.push(async () => {
    release();
    await bridge.close();
    await rm(home, { recursive: true, force: true });
  });
  const env = bridge.decorateServerEnv({}, { compactTools: true });
  const [url, options] = JSON.parse(env.OPENCODE_CONFIG_CONTENT!).plugin[0];
  const module = await import(url);
  const plugin = await module.default({ client: {} }, options);
  const context = { sessionID: "native", directory: home, ask: vi.fn(async () => {}) };
  return {
    bridge,
    plugin,
    context,
    handler,
    allowed,
    disable: () => {
      release();
      release = bridge.bindSession({ sessionId: "native", env: {} });
    },
    unbind: () => release(),
  };
}

describe("compact native Amble tools", () => {
  it("loads tools on demand unless the full list was asked for", async () => {
    const s = await setup();
    const tools = async (env: Record<string, string>) => {
      const decorated = s.bridge.decorateServerEnv(env);
      const [url, options] = JSON.parse(decorated.OPENCODE_CONFIG_CONTENT!).plugin[0];
      const module = await import(url);
      return (await module.default({ client: {} }, options)).tool;
    };
    const onDemand = await tools({});
    expect(Object.keys(onDemand)).toEqual(["amble_tools", "amble_call"]);
    const full = await tools({ AMBLE_OPENCODE_TOOL_LIST: "full" });
    expect(Object.keys(full)).toHaveLength(45);
    expect(Object.keys(full)).toContain("amble_create_agents");
  });

  it("asks under the pre-Amble name too, so saved ask rules keep applying", async () => {
    const s = await setup();
    await s.plugin.tool.amble_call.execute(
      { name: "fixture_2", arguments: { value: "x" } },
      s.context,
    );
    expect(
      s.context.ask.mock.calls.map(([request]) => (request as { permission: string }).permission),
    ).toEqual(["amble_fixture_2", "paseo_fixture_2"]);
  });

  it("keeps every permitted tool discoverable behind two schemas and executes exact arguments", async () => {
    const s = await setup();
    expect(Object.keys(s.plugin.tool)).toEqual(["amble_tools", "amble_call"]);
    const page = async (offset: number) =>
      JSON.parse((await s.plugin.tool.amble_tools.execute({ offset }, s.context)).output);
    const first = await page(0),
      second = await page(first.nextOffset),
      third = await page(second.nextOffset);
    expect(
      [...first.tools, ...second.tools, ...third.tools].map((d: { name: string }) => d.name),
    ).toEqual([...s.allowed.keys()]);
    expect(third.nextOffset).toBeUndefined();
    const schema = JSON.parse(
      (await s.plugin.tool.amble_tools.execute({ name: "create_agents" }, s.context)).output,
    );
    expect(schema.inputSchema.required).toEqual(["value"]);
    expect(schema.inputSchema.properties.value.type).toBe("string");
    const result = await s.plugin.tool.amble_call.execute(
      { name: "create_agents", arguments: { value: "team" } },
      s.context,
    );
    expect(result.output).toBe('{"value":"team"}');
    expect(s.handler).toHaveBeenCalledWith({ value: "team" }, {});
    expect(s.context.ask).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "amble_create_agents" }),
    );
  });

  it("does not disclose or execute tools outside the live caller catalog", async () => {
    const s = await setup();
    await expect(
      s.plugin.tool.amble_tools.execute({ name: "fixture_44" }, s.context),
    ).rejects.toThrow("unavailable");
    await expect(
      s.plugin.tool.amble_call.execute(
        { name: "fixture_44", arguments: { value: "denied" } },
        s.context,
      ),
    ).rejects.toThrow("unavailable");
    s.disable();
    expect(
      JSON.parse((await s.plugin.tool.amble_tools.execute({}, s.context)).output).tools,
    ).toEqual([]);
    await expect(
      s.plugin.tool.amble_call.execute(
        { name: "create_agents", arguments: { value: "denied" } },
        s.context,
      ),
    ).rejects.toThrow("unavailable");
    expect(s.handler).not.toHaveBeenCalled();
    expect(s.context.ask).not.toHaveBeenCalled();
  });

  it("retains native approval, host argument validation and retired-session denial", async () => {
    const s = await setup();
    s.context.ask.mockRejectedValueOnce(new Error("native approval denied"));
    await expect(
      s.plugin.tool.amble_call.execute(
        { name: "create_agents", arguments: { value: "denied" } },
        s.context,
      ),
    ).rejects.toThrow("native approval denied");
    await expect(
      s.plugin.tool.amble_call.execute(
        { name: "create_agents", arguments: { value: 1 } },
        s.context,
      ),
    ).rejects.toThrow("Invalid tool arguments");
    s.unbind();
    await expect(
      s.plugin.tool.amble_call.execute(
        { name: "create_agents", arguments: { value: "denied" } },
        s.context,
      ),
    ).rejects.toThrow();
    expect(s.handler).not.toHaveBeenCalled();
  });

  it("injects the existing native bridge only into the native remote executor", async () => {
    const s = await setup();
    const ref = { sourceServerId: "desktop", provider: "claude", model: "opus" };
    const id = remoteProviderId(ref.sourceServerId);
    const registry = buildProviderRegistry(createTestLogger(), {
      openCodeBridge: s.bridge,
      remoteContextAuthority: { authorize: vi.fn(), authorizeNativeOwner: vi.fn() } as never,
      providerOverrides: {
        [id]: { extends: "remote", label: "Desktop PC", remoteModels: [ref] },
        [`${id}-opencode`]: {
          extends: "remote",
          label: "Desktop PC · OpenCode",
          remoteModels: [ref],
          params: { ambleRemoteExecutor: "opencode" },
        },
      },
    });
    const native = registry[`${id}-opencode`]!.createClient(createTestLogger());
    const managed = registry[id]!.createClient(createTestLogger());
    expect(native.capabilities.supportsNativePaseoTools).toBe(true);
    expect(managed.capabilities.supportsNativePaseoTools).toBe(true);
    expect(managed.capabilities.supportsMcpServers).toBe(false);
    await native.shutdown?.();
    await managed.shutdown?.();
  });
});
