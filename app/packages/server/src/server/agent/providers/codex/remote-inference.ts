/**
 * Owner-only source inference keeps Codex's native sign-in on its computer.
 * Empty environments remove project execution tools. Native account skills can
 * still be read by Codex, so this is not the no-tool boundary used for lending
 * to Developers. Source admission must recheck current Owner authority.
 */
export function codexRemoteInferenceConfig(): Record<string, unknown> {
  return {
    approval_policy: "never",
    sandbox_mode: "read-only",
    web_search: "disabled",
    project_doc_max_bytes: 0,
    notify: [],
    mcp_servers: {},
    features: {
      apps: false,
      goals: false,
      hooks: false,
      memories: false,
      multi_agent: false,
      personality: false,
      remote_plugin: false,
      shell_tool: false,
      skill_mcp_dependency_install: false,
      unified_exec: false,
    },
  };
}

/** Apply after caller options so modes, MCP and permission grants cannot widen it. */
export function applyCodexRemoteInferenceRequest(
  params: Record<string, unknown>,
  enabled = true,
): void {
  if (!enabled) return;
  params.environments = [];
  params.approvalPolicy = "never";
  params.approvalsReviewer = "user";
  const base = Object.fromEntries(
    Object.entries((params.config as Record<string, unknown> | undefined) ?? {}).filter(
      ([key]) => key !== "mcp_servers" && !key.startsWith("mcp_servers."),
    ),
  );
  params.config = { ...base, ...codexRemoteInferenceConfig() };
  if ("threadId" in params) params.sandboxPolicy = { type: "readOnly" };
  else {
    params.sandbox = "read-only";
    params.ephemeral = true;
  }
  delete params.collaborationMode;
}

export function assertCodexRemoteInferenceRuntime(
  enabled: boolean | undefined,
  userAgent: unknown,
): void {
  if (!enabled) return;
  const version = typeof userAgent === "string" ? userAgent.match(/(\d+)\.(\d+)\.(\d+)/) : null;
  const supported = version && (Number(version[1]) > 0 || Number(version[2]) >= 156);
  if (!supported)
    throw new Error(
      "Codex 0.156.0 or newer is required to use this account from another computer.",
    );
}

/** Process-wide overrides apply before Codex loads any saved MCP servers or hooks. */
export function codexRemoteInferenceLaunchArgs(): string[] {
  return Object.entries(codexRemoteInferenceConfig()).flatMap(([key, value]) => [
    "-c",
    `${key}=${tomlValue(value)}`,
  ]);
}

function tomlValue(value: unknown): string {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return `{${Object.entries(value)
      .map(([key, entry]) => `${key}=${tomlValue(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
