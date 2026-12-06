import { expect, test, vi } from "vitest";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import {
  registerAgentExtensionToolsInScope,
  type AgentExtension,
  type AgentExtensionToolPort,
} from "./index.js";

function fixture() {
  let allowed = true;
  let enabled = true;
  let generation = "one";
  const extension: AgentExtension = {
    id: "video-editor",
    generation,
    actions: [
      {
        method: "trim_clip",
        title: "Trim clip",
        description: "Trim a clip in the editor.",
        inputSchema: { type: "object" },
      },
    ],
  };
  const access: AgentWorkflowAccess = {
    agentId: "agent",
    workspaceId: "workspace",
    projectId: "project",
    cwd: "C:/project",
    scopeId: "owner-scope",
    current: () => allowed,
    authorize: async (operation) => allowed && operation === "extension",
  };
  const port: AgentExtensionToolPort = {
    resolveAccess: async () => access,
    list: () => (enabled ? [{ ...extension, generation }] : []),
    current: (id, expected) => enabled && id === extension.id && expected === generation,
    invoke: vi.fn(async () => ({ revision: "two" })),
  };
  const tools = new Map<string, PaseoToolDefinition>();
  registerAgentExtensionToolsInScope(
    { callerAgentId: "agent", agentSchemas: true },
    port,
    (name, config, handler) => tools.set(name, { ...config, name, handler }),
  );
  const call = {
    extensionId: extension.id,
    action: "trim_clip",
    generation: "one",
    arguments: { clipId: "clip" },
  };
  return {
    tools,
    port,
    access,
    call,
    setAllowed: (value: boolean) => {
      allowed = value;
    },
    setEnabled: (value: boolean) => {
      enabled = value;
    },
    setGeneration: (value: string) => {
      generation = value;
    },
  };
}

test("live discovery observes install/disable without rebuilding the agent catalog", async () => {
  const f = fixture();
  const list = f.tools.get("list_extensions")!.handler;
  expect(await list({ query: "clip" }, {})).toMatchObject({
    structuredContent: { extensions: [{ id: "video-editor" }] },
  });
  expect(await list({ extensionId: "video-editor", limit: 1 }, {})).toMatchObject({
    structuredContent: {
      paging: "actions",
      extensions: [{ actions: [{ method: "trim_clip", inputSchema: { type: "object" } }] }],
      nextOffset: null,
    },
  });
  f.setEnabled(false);
  expect(await list({}, {})).toMatchObject({ structuredContent: { extensions: [] } });
  f.setEnabled(true);
  expect(await list({}, {})).toMatchObject({
    structuredContent: { extensions: [{ generation: "one" }] },
  });
});

test("native calls bind the caller scope and reject forged scope, stale generations and unavailable callers", async () => {
  const f = fixture();
  const invoke = f.tools.get("call_extension")!.handler;
  expect(await invoke(f.call, {})).toMatchObject({
    structuredContent: {
      extensionId: "video-editor",
      action: "trim_clip",
      result: { revision: "two" },
    },
  });
  expect(f.port.invoke).toHaveBeenCalledExactlyOnceWith("video-editor", "trim_clip", "one", {
    clipId: "clip",
    projectId: "project",
    workspaceId: "workspace",
  });
  for (const key of ["projectId", "workspaceId"]) {
    expect((await invoke({ ...f.call, arguments: { [key]: "foreign" } }, {})).isError).toBe(true);
  }
  f.setGeneration("new");
  expect((await invoke(f.call, {})).isError).toBe(true);
  f.setAllowed(false);
  expect((await f.tools.get("list_extensions")!.handler({}, {})).isError).toBe(true);
  expect(f.port.invoke).toHaveBeenCalledTimes(1);
});

test("revocation and extension reload fence delayed results and errors stay redacted", async () => {
  const f = fixture();
  let release!: (output: unknown) => void;
  f.port.invoke = vi.fn(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = f.tools.get("call_extension")!.handler(f.call, {});
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  f.setAllowed(false);
  release({ private: "must not escape" });
  expect(JSON.stringify(await pending)).not.toContain("must not escape");
  f.setAllowed(true);
  let guard!: () => void;
  f.port.invoke = async () => ({ revision: "two" });
  const result = await f.tools.get("call_extension")!.handler(f.call, {
    retainOutputGuard: (_result, current) => {
      guard = current;
    },
  });
  expect(result.isError).not.toBe(true);
  f.setGeneration("reloaded");
  expect(guard).toThrow("EXTENSION_TOOL_DENIED");
  f.setGeneration("one");
  f.port.invoke = async () => {
    throw new Error("C:/secret/token abc");
  };
  const failed = await f.tools.get("call_extension")!.handler(f.call, {});
  expect(failed.isError).toBe(true);
  expect(JSON.stringify(failed)).not.toContain("secret");
  f.port.invoke = async () => {
    throw new Error("VIDEO_EDITOR_REVISION_CONFLICT");
  };
  const conflict = await f.tools.get("call_extension")!.handler(f.call, {});
  expect(conflict.isError).toBe(true);
  expect(JSON.stringify(conflict)).toContain("VIDEO_EDITOR_REVISION_CONFLICT");
  f.port.invoke = async () => {
    throw new Error("Failed reading C:/secret/token VIDEO_EDITOR_X");
  };
  expect(JSON.stringify(await f.tools.get("call_extension")!.handler(f.call, {}))).not.toContain(
    "VIDEO_EDITOR_X",
  );
});

test("schema manifests cannot execute without a caller, and voice catalogs keep their restriction", async () => {
  const f = fixture();
  const tools = new Map<string, PaseoToolDefinition>();
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => tools.set(name, { ...config, name, handler });
  registerAgentExtensionToolsInScope({ agentSchemas: true }, f.port, register);
  expect((await tools.get("call_extension")!.handler(f.call, {})).isError).toBe(true);
  tools.clear();
  registerAgentExtensionToolsInScope(
    { callerAgentId: "agent", agentSchemas: true, voiceOnly: true },
    f.port,
    register,
  );
  expect(tools.size).toBe(0);
  expect(f.port.invoke).not.toHaveBeenCalled();
});

test("with no extension installed, discovery is an empty page and calls fail without invoking anything", async () => {
  const f = fixture();
  f.setEnabled(false);
  const list = f.tools.get("list_extensions")!.handler;
  expect(await list({}, {})).toMatchObject({
    structuredContent: { extensions: [], total: 0, nextOffset: null },
  });
  expect(await list({ extensionId: "video-editor" }, {})).toMatchObject({
    structuredContent: { extensions: [], total: 0 },
  });
  const missing = await f.tools.get("call_extension")!.handler(f.call, {});
  expect(missing.isError).toBe(true);
  expect(JSON.stringify(missing)).toContain("EXTENSION_TOOL_UNAVAILABLE");
  expect(f.port.invoke).not.toHaveBeenCalled();
});

test("argument validation failures name the rejected fields instead of claiming the tool is unavailable", async () => {
  const f = fixture();
  const issues = [
    { code: "invalid_type", path: ["expectedRevision"], message: "private value text" },
    { code: "unrecognized_keys", path: ["edits", 0], keys: ["bogus"], message: "x" },
  ];
  f.port.invoke = vi.fn(async () => {
    throw new Error(JSON.stringify(issues, null, 2));
  });
  const result = await f.tools.get("call_extension")!.handler(f.call, {});
  const text = JSON.stringify(result);
  expect(result.isError).toBe(true);
  expect(text).toContain("EXTENSION_TOOL_INVALID_ARGUMENTS");
  expect(text).toContain("expectedRevision");
  expect(text).toContain("edits.0.bogus");
  expect(text).not.toContain("EXTENSION_TOOL_UNAVAILABLE");
  expect(text).not.toContain("private value text");

  const malformed = await f.tools.get("call_extension")!.handler({ ...f.call, extra: 1 }, {});
  expect(JSON.stringify(malformed)).toContain("EXTENSION_TOOL_INVALID_ARGUMENTS");
});

test("disabling the extension while a call is in flight withholds its result", async () => {
  const f = fixture();
  let release!: (output: unknown) => void;
  f.port.invoke = vi.fn(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = f.tools.get("call_extension")!.handler(f.call, {});
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  f.setEnabled(false);
  release({ private: "must not escape" });
  expect(JSON.stringify(await pending)).not.toContain("must not escape");
});
