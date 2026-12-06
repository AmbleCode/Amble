import { expect, test, vi } from "vitest";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import {
  createAgentPublishHostPort,
  registerAgentPublishToolsInScope,
  type AgentPublishAccess,
} from "./index.js";

function fixture() {
  const access: AgentPublishAccess = {
    agentId: "caller",
    workspaceId: "workspace",
    projectId: "project",
    cwd: "/project",
    scopeId: "scope",
    authorize: async () => true,
  };
  let commands = 0;
  const port = createAgentPublishHostPort({
    resolveAccess: async () => access,
    environment: {
      readTextFile: () => null,
      exists: () => false,
      join: (...parts) => parts.join("/"),
      env: {},
      async run() {
        commands++;
        return { ok: false, stdout: "", stderr: "private error" };
      },
    },
  });
  const tools = new Map<string, PaseoToolDefinition>();
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => tools.set(name, { ...config, description: config.description ?? "", name, handler });
  return { access, port, tools, register, commands: () => commands };
}

test("mounted registrar executes real inspectors and preparation/recovery through the host adapter", async () => {
  const { port, tools, register, commands } = fixture();
  registerAgentPublishToolsInScope({ callerAgentId: "caller", agentSchemas: true }, port, register);
  expect([...tools.keys()]).toEqual([
    "inspect_publish",
    "prepare_publish",
    "get_publish_preparation",
  ]);
  const inspected = await tools.get("inspect_publish")!.handler({}, {});
  expect(inspected.isError).not.toBe(true);
  expect(inspected.structuredContent).toMatchObject({
    workspaceId: "workspace",
    inspection: { readiness: "unknown" },
  });
  // One version probe per host-run provider CLI.
  expect(commands()).toBe(6);
  const result = await tools
    .get("prepare_publish")!
    .handler({ requestId: "r1", selection: { target: "custom", scriptId: "missing" } }, {});
  expect(result.structuredContent).toMatchObject({
    executable: false,
    code: "AGENT_PUBLISH_APPROVAL_UNAVAILABLE",
    inspection: { readiness: "blocked" },
  });
  const preparationId = (result.structuredContent as { preparationId: string }).preparationId;
  const recovered = await tools.get("get_publish_preparation")!.handler({ preparationId }, {});
  expect(recovered.structuredContent).toEqual(result.structuredContent);
  port.service.dispose();
});

test.each([
  {},
  { agentSchemas: false },
  { callerAgentId: "caller", voiceOnly: true },
  { agentSchemas: true, voiceOnly: true },
  { callerAgentId: "caller", agentSchemas: true, voiceOnly: true },
])("does not register outside an eligible agent scope %j", (scope) => {
  const { port, tools, register } = fixture();
  registerAgentPublishToolsInScope(scope, port, register);
  expect(tools.size).toBe(0);
});

test("explicit agent manifest includes the same three schemas as a bound caller", () => {
  const manifest = fixture();
  const bound = fixture();
  registerAgentPublishToolsInScope({ agentSchemas: true }, manifest.port, manifest.register);
  registerAgentPublishToolsInScope(
    { callerAgentId: "caller", agentSchemas: true },
    bound.port,
    bound.register,
  );
  expect([...manifest.tools.keys()]).toEqual([
    "inspect_publish",
    "prepare_publish",
    "get_publish_preparation",
  ]);
  for (const [name, definition] of manifest.tools) {
    expect(definition.inputSchema).toBe(bound.tools.get(name)!.inputSchema);
    expect(definition.description).toBe(bound.tools.get(name)!.description);
  }
  expect(manifest.commands()).toBe(0);
});

test("every unbound manifest handler denies before resolving an actor or calling the service", async () => {
  const { port, tools, register, commands } = fixture();
  const resolve = vi.spyOn(port, "resolveAccess");
  const inspect = vi.spyOn(port.service, "inspect");
  const prepare = vi.spyOn(port.service, "prepare");
  const recover = vi.spyOn(port.service, "get");
  registerAgentPublishToolsInScope({ agentSchemas: true }, port, register);
  const inputs: Record<string, unknown> = {
    inspect_publish: {},
    prepare_publish: { requestId: "r1", selection: { target: "web", provider: "vercel" } },
    get_publish_preparation: { preparationId: "existing-preparation" },
  };
  expect(tools.size).toBe(3);
  for (const [name, tool] of tools) {
    expect(await tool.handler(inputs[name], {})).toMatchObject({
      isError: true,
      structuredContent: { code: "AGENT_PUBLISH_DENIED" },
    });
  }
  expect(resolve).not.toHaveBeenCalled();
  expect(inspect).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
  expect(recover).not.toHaveBeenCalled();
  expect(commands()).toBe(0);
});

test("agent schema intent cannot register publication tools without a host port", () => {
  const { tools, register } = fixture();
  registerAgentPublishToolsInScope({ agentSchemas: true }, undefined, register);
  expect(tools.size).toBe(0);
});

test("caller mismatch and extra confirmation return redacted denial/invalid diagnostics", async () => {
  const { port, tools, register, access } = fixture();
  registerAgentPublishToolsInScope({ callerAgentId: "caller" }, port, register);
  expect(
    await tools
      .get("prepare_publish")!
      .handler(
        { requestId: "r1", selection: { target: "web", provider: "vercel" }, confirm: true },
        {},
      ),
  ).toMatchObject({ isError: true, structuredContent: { code: "AGENT_PUBLISH_INVALID" } });
  access.agentId = "other";
  expect(await tools.get("inspect_publish")!.handler({}, {})).toMatchObject({
    isError: true,
    structuredContent: { code: "AGENT_PUBLISH_DENIED" },
  });
});

test("arbitrary host failures cannot expose provider output, paths or credentials", async () => {
  const { port, tools, register } = fixture();
  port.resolveAccess = async () => {
    throw new Error("C:/private/key.pem SECRET");
  };
  registerAgentPublishToolsInScope({ callerAgentId: "caller" }, port, register);
  const result = await tools.get("inspect_publish")!.handler({}, {});
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { code: "AGENT_PUBLISH_UNAVAILABLE" },
  });
  expect(JSON.stringify(result)).not.toContain("SECRET");
});
