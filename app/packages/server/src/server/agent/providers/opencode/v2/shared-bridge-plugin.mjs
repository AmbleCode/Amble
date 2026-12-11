// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { STRUCTURED_OUTPUT_TOOL } from "./structured-output-plugin.mjs";

// OpenAI-compatible providers cap the tools array (OpenCode Zen rejects more
// than 128). Leave room for OpenCode's built-in and configured MCP tools.
const MAX_INDIVIDUAL_TOOLS = 96;
// A refused fetch proves the previous bridge stopped listening. Runtimes report
// it differently: Node puts the code on `cause`, Bun puts it on the error.
export function isRefused(error) {
  const code = error?.code ?? error?.cause?.code;
  return code === "ECONNREFUSED" || code === "ConnectionRefused";
}

// OpenCode owns this plugin for the lifetime of a location. Amble supplies only
// live, per-session bindings over the authenticated OpenCode RPC channel.
export async function registerSharedBridge(context) {
  const state = await import(new URL("./state.mjs", import.meta.url).href);
  const { bindings, definitions } = state.stateFor(context.location);
  const registrations = new Map();
  const adopted = new Set();
  // Same-named tools that OpenCode registered before Amble's MCP tools, by tool name.
  const natives = new Map();
  // OpenCode leaves permission checks to plugin tools. Older servers have no check to call:
  // they keep running Amble tools through Amble approval, without Amble-hosted MCP tools.
  const checksPermissions = typeof context.permission?.assert === "function";
  let updating = Promise.resolve();
  async function request(binding, pathname, body, allowMissing = false, signal) {
    const requestSignal = signal ?? (body === undefined ? AbortSignal.timeout(5_000) : undefined);
    const response = await fetch(new URL(`/_internal/opencode${pathname}`, binding.baseUrl), {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${binding.token}`, "Content-Type": "application/json" },
      signal: requestSignal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const detail = formatErrorDetail(payload?.issues ?? payload?.details);
      const message = payload?.error ?? `Amble tool bridge returned HTTP ${response.status}`;
      const error = new Error(detail ? `${message}: ${detail}` : message);
      error.status = response.status;
      if (detail) error.details = detail;
      throw error;
    }
    return await response.json();
  }
  async function find(sessionID) {
    const seen = new Set();
    while (sessionID && !seen.has(sessionID)) {
      seen.add(sessionID);
      const binding = bindings.get(sessionID);
      if (binding) return { ...binding, sessionID };
      sessionID = (await context.session.get({ sessionID })).parentID;
    }
    return null;
  }
  async function bound(sessionID) {
    const scope = await find(sessionID);
    if (!scope) throw new Error("OpenCode session is not bound to an Amble agent");
    return scope;
  }
  // V2's normalized permission owner replaces v1 Tool.Context.ask.
  async function approve(call, name) {
    await context.permission.assert({
      sessionID: call.sessionID,
      agent: call.agent,
      action: `amble_${name}`,
      resources: ["*"],
      save: ["*"],
      metadata: {},
    });
  }
  // The caller's permitted catalog, resolved from the host on every use.
  async function available(sessionID) {
    const scope = await bound(sessionID);
    const granted = await request(
      scope,
      `/sessions/${encodeURIComponent(scope.sessionID)}/context?tools`,
    );
    const names = new Set(granted?.tools ?? []);
    return { scope, tools: [...definitions.values()].filter((tool) => names.has(tool.name)) };
  }
  async function readBoundContext(sessionID, binding, query = "") {
    try {
      return await request(
        binding,
        `/sessions/${encodeURIComponent(sessionID)}/context${query}`,
        undefined,
        true,
      );
    } catch (error) {
      // A refusal or rejected credentials means this bridge no longer serves the binding.
      if (error?.status !== 401 && !isRefused(error)) throw error;
      return null;
    }
  }
  async function install(binding) {
    const manifest = await request(
      binding,
      `/tools?sessionID=${encodeURIComponent(binding.sessionID)}`,
    );
    const conflicts = manifest.tools.filter((tool) => {
      const registered = definitions.get(tool.name);
      return registered && JSON.stringify(registered) !== JSON.stringify(tool);
    });
    if (conflicts.length > 0) await retireUnusedDefinitions(conflicts);
    for (const definition of manifest.tools) await installDefinition(definition);
    if (checksPermissions)
      for (const definition of manifest.mcpTools ?? []) await installMcpTool(definition.name);
  }
  // One registration serves every session that has an MCP tool of this name. The context hook
  // gives each session its own definition, and execution routes to that session's server.
  async function installMcpTool(name) {
    const key = mcpKey(name);
    if (registrations.has(key)) return;
    const registration = await context.tool.transform((editor) => {
      // The user's own OpenCode configuration can register a tool with the same name. Sessions
      // that do not have an Amble MCP tool of that name keep that tool. OpenCode validates input
      // against the registered schema, so it stays permissive for both tools.
      const native = editor.get?.(name);
      if (native) natives.set(name, native);
      else natives.delete(name);
      editor.add({
        name,
        description: `MCP tool ${name} provided by Amble`,
        input: { type: "object", additionalProperties: true },
        options: { codemode: false },
        async execute(input, call) {
          const scope = await find(call.sessionID);
          if (!scope || !(await ownsMcpTool(scope, name))) {
            if (native) return withoutOutput(await native.execute(input, call));
            throw new Error(
              scope
                ? `MCP tool ${name} is not available to this session`
                : "OpenCode session is not bound to an Amble agent",
            );
          }
          await assertPermission(name, input, call);
          const result = await request(
            scope,
            `/sessions/${encodeURIComponent(scope.sessionID)}/mcp-tools/${encodeURIComponent(name)}`,
            input ?? {},
            false,
            call.signal,
          );
          if (result.isError)
            throw new Error(
              result.content
                .flatMap((part) => (part.type === "text" ? [part.text] : []))
                .join("\n")
                .trim() || "MCP tool returned an error",
            );
          return {
            content: result.content.map(toOpenCodeContent),
            metadata: { paseoMcpTool: name },
          };
        },
      });
    });
    registrations.set(key, registration);
    definitions.set(key, { mcpTool: name });
  }
  async function assertPermission(action, input, call) {
    await context.permission.assert({
      sessionID: call.sessionID,
      agent: call.agent,
      action,
      resources: ["*"],
      save: ["*"],
      metadata: { input: input ?? {} },
      source: { type: "tool", messageID: call.messageID, id: call.id },
    });
  }
  async function ownsMcpTool(scope, name) {
    const own = await request(
      scope,
      `/sessions/${encodeURIComponent(scope.sessionID)}/context?tools`,
    );
    return (own.mcpTools ?? []).some((tool) => tool.name === name);
  }
  // A child session starts its first request right away, so Amble prepares it, including its
  // environment, before the request is built.
  async function adopt(scope, sessionID) {
    if (scope.sessionID === sessionID || adopted.has(sessionID)) return;
    await request(
      scope,
      `/sessions/${encodeURIComponent(scope.sessionID)}/descendants/${encodeURIComponent(sessionID)}`,
      {},
      true,
      AbortSignal.timeout(10_000),
    );
    adopted.add(sessionID);
  }
  async function retireUnusedDefinitions(conflicts) {
    // A tool name is registered once per location. Another session can still
    // use that definition, even when the session being rebound no longer does.
    const contexts = await Promise.all(
      [...bindings].map(async ([sessionID, binding]) => [
        sessionID,
        await readBoundContext(sessionID, binding, "?tools"),
      ]),
    );
    const inUse = new Set(contexts.flatMap(([, scope]) => (scope ? scope.tools : [])));
    for (const { name } of conflicts) {
      if (inUse.has(name)) throw new Error(`Conflicting Amble tool definition: ${name}`);
    }
    for (const [sessionID, scope] of contexts) {
      if (!scope) bindings.delete(sessionID);
    }
    for (const { name } of conflicts) {
      await registrations.get(name)?.dispose();
      registrations.delete(name);
      definitions.delete(name);
    }
  }
  async function installDefinition(definition) {
    if (registrations.has(definition.name)) return;
    const registration = await context.tool.transform((editor) => {
      editor.add({
        name: `amble_${definition.name}`,
        description: definition.description,
        input: definition.inputSchema,
        options: { codemode: false },
        async execute(input, call) {
          await bound(call.sessionID);
          if (checksPermissions) await assertPermission(`paseo_${definition.name}`, input, call);
          await approve(call, definition.name);
          // Approval can outlive the caller's binding. Resolve it again, then let
          // the host enforce that binding's current tool grants.
          const scope = await bound(call.sessionID);
          const result = await request(
            scope,
            `/sessions/${encodeURIComponent(scope.sessionID)}/tools/${encodeURIComponent(definition.name)}`,
            input,
            false,
            call.signal,
          );
          return {
            content: result.content.map(toOpenCodeContent),
            metadata: { paseoTool: definition.name },
          };
        },
      });
    });
    registrations.set(definition.name, registration);
    definitions.set(definition.name, definition);
  }
  async function clearUnusedDefinitions() {
    if (bindings.size) return;
    await Promise.all([...registrations.values()].map((registration) => registration.dispose()));
    registrations.clear();
    definitions.clear();
  }
  // Reinstall live tools before this plugin generation is made visible.
  // Definitions are kept in memory, so unavailable owners cannot delay reload.
  for (const definition of definitions.values())
    if (definition.mcpTool === undefined) await installDefinition(definition);
    else if (checksPermissions) await installMcpTool(definition.mcpTool);
  // A provider that caps the tools array resolves the catalog through these two
  // entries instead of one schema per tool. Sessions opt in when they bind.
  const compactRegistration = await context.tool.transform((editor) => {
    editor.add({
      name: "amble_tools",
      description:
        "Discover this agent's permitted Amble tools. Search by query, page with offset, or provide name for its input schema. Use amble_call to run a tool.",
      input: {
        type: "object",
        properties: {
          query: { type: "string" },
          offset: { type: "integer", minimum: 0 },
          name: { type: "string" },
        },
        additionalProperties: false,
      },
      options: { codemode: false },
      async execute({ query, offset = 0, name }, call) {
        const { tools } = await available(call.sessionID);
        if (name !== undefined) {
          const definition = tools.find((tool) => tool.name === name);
          if (!definition) throw new Error("Unknown or unavailable Amble tool");
          return { content: JSON.stringify(definition), metadata: {} };
        }
        const matches = tools.filter((tool) =>
          `${tool.name} ${tool.description}`.toLowerCase().includes((query ?? "").toLowerCase()),
        );
        const page = matches.slice(offset, offset + 20);
        return {
          content: JSON.stringify({
            tools: page.map((tool) => ({
              name: tool.name,
              description: tool.description.slice(0, 400),
            })),
            ...(offset + page.length < matches.length ? { nextOffset: offset + page.length } : {}),
          }),
          metadata: {},
        };
      },
    });
    editor.add({
      name: "amble_call",
      description:
        "Run a permitted Amble tool by exact name and arguments. Fetch its schema with amble_tools first. Existing permissions apply.",
      input: {
        type: "object",
        properties: {
          name: { type: "string" },
          arguments: { type: "object", additionalProperties: true },
        },
        required: ["name", "arguments"],
        additionalProperties: false,
      },
      options: { codemode: false },
      async execute(input, call) {
        const { tools } = await available(call.sessionID);
        const definition = tools.find((tool) => tool.name === input.name);
        if (!definition) throw new Error("Unknown or unavailable Amble tool");
        if (checksPermissions)
          await assertPermission(`paseo_${definition.name}`, input.arguments, call);
        await approve(call, definition.name);
        // Re-resolve after approval: a revoked binding cannot use the old catalog.
        const current = await available(call.sessionID);
        if (!current.tools.some((tool) => tool.name === input.name))
          throw new Error("Unknown or unavailable Amble tool");
        const result = await request(
          current.scope,
          `/sessions/${encodeURIComponent(current.scope.sessionID)}/tools/${encodeURIComponent(definition.name)}`,
          input.arguments,
          false,
          call.signal,
        );
        return {
          content: result.content.map(toOpenCodeContent),
          metadata: { paseoTool: definition.name },
        };
      },
    });
  });
  const object = { type: "object", additionalProperties: true };
  const rpc = await context.rpc.register(
    {
      id: "paseo.bridge",
      methods: {
        bind: { input: object, output: object },
        unbind: { input: object, output: object },
        refresh: { input: object, output: object },
      },
      events: {},
    },
    {
      bind: async (input) => {
        if (
          typeof input.sessionID !== "string" ||
          typeof input.baseUrl !== "string" ||
          typeof input.token !== "string"
        )
          throw new Error("Invalid Amble bridge binding");
        const next = updating
          .catch(() => undefined)
          .then(async () => {
            const previous = bindings.get(input.sessionID);
            if (
              previous &&
              (previous.baseUrl !== input.baseUrl || previous.token !== input.token)
            ) {
              const active = await readBoundContext(input.sessionID, previous);
              if (active)
                return { error: "OpenCode session is already bound to another Amble bridge" };
              bindings.delete(input.sessionID);
              await clearUnusedDefinitions();
            }
            await install(input);
            bindings.set(input.sessionID, {
              baseUrl: input.baseUrl,
              token: input.token,
              ...(input.compactTools === true ? { compactTools: true } : {}),
            });
            return { features: { mcpTools: checksPermissions } };
          });
        updating = next;
        return await next;
      },
      unbind: async (input) => {
        const next = updating
          .catch(() => undefined)
          .then(async () => {
            const binding = bindings.get(input.sessionID);
            if (binding && binding.token === input.token && binding.baseUrl === input.baseUrl)
              bindings.delete(input.sessionID);
            await clearUnusedDefinitions();
            return {};
          });
        updating = next;
        await next;
        return {};
      },
      refresh: async () => {
        await context.provider.reload();
        await context.model.reload();
        await context.agent.reload();
        await context.command.reload();
        await context.skill.reload();
        return {};
      },
    },
  );
  function filterTools(input, binding, scope) {
    const tools = scope?.tools ?? [];
    // A catalog larger than the provider's tool cap resolves through amble_tools/amble_call.
    const compact = binding?.compactTools ?? definitions.size > MAX_INDIVIDUAL_TOOLS;
    const names = compact
      ? tools.length
        ? ["amble_tools", "amble_call"]
        : []
      : tools.map((name) => `amble_${name}`);
    const allowed = new Set(names);
    const mcpTools = new Map((scope?.mcpTools ?? []).map((tool) => [tool.name, tool]));
    for (const name of Object.keys(input.tools)) {
      if (definitions.has(mcpKey(name))) {
        const own = mcpTools.get(name);
        const native = natives.get(name);
        if (own) input.tools[name] = { description: own.description, input: own.inputSchema };
        else if (native)
          input.tools[name] = { description: native.description, input: native.input };
        else delete input.tools[name];
        continue;
      }
      if (
        (name.startsWith("amble_") || name.startsWith("lyre_") || name.startsWith("paseo_")) &&
        name !== STRUCTURED_OUTPUT_TOOL &&
        !allowed.has(name)
      )
        delete input.tools[name];
    }
  }
  const filter = await context.session.hook("context", async (input) => {
    const binding = await find(input.sessionID);
    if (binding) await adopt(binding, input.sessionID);
    const scope =
      binding &&
      (await request(binding, `/sessions/${encodeURIComponent(binding.sessionID)}/context?tools`));
    filterTools(input, binding, scope);
    // The instructions of Amble-hosted MCP servers go with every turn request of the session and its
    // descendants. OpenCode loads instruction entries before this hook runs, so an entry written
    // when a child is adopted would miss the child's first request.
    if (scope?.mcpInstructions) input.system.push({ type: "text", text: scope.mcpInstructions });
  });
  const compaction = await context.session.hook("compaction", async (input) => {
    const binding = await find(input.sessionID);
    // A missing catalog does not prevent OpenCode from summarizing stored history.
    const scope =
      binding &&
      (await request(
        binding,
        `/sessions/${encodeURIComponent(binding.sessionID)}/context?tools`,
      ).catch(() => null));
    filterTools(input, binding, scope);
  });
  return async () => {
    await compaction.dispose();
    await filter.dispose();
    await rpc.dispose();
    await compactRegistration.dispose();
    await Promise.all([...registrations.values()].map((registration) => registration.dispose()));
  };
}

// Amble's MCP tool declares no output schema, so a same-named tool's output becomes content.
function withoutOutput({ output, ...result }) {
  if (result.content !== undefined || output === undefined) return result;
  return {
    ...result,
    content: [{ type: "text", text: typeof output === "string" ? output : JSON.stringify(output) }],
  };
}

function mcpKey(name) {
  return `mcp:${name}`;
}

function toOpenCodeContent(part) {
  if (part.type === "image")
    return { type: "file", uri: `data:${part.mimeType};base64,${part.data}`, mime: part.mimeType };
  if (part.type === "text") return part;
  return { type: "text", text: JSON.stringify(part) };
}

function formatErrorDetail(details) {
  if (!Array.isArray(details)) return typeof details === "string" ? details : "";
  return details
    .map((issue) => {
      const path = Array.isArray(issue?.path) && issue.path.length ? issue.path.join(".") : "input";
      return `${path}: ${issue?.message ?? "Invalid value"}`;
    })
    .join("; ");
}
