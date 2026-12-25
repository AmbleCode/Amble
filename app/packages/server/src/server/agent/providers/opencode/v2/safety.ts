import { isSessionNotFoundError, type SessionInfo } from "@opencode/client";
import type { Logger } from "pino";
import type { AgentSessionConfig } from "../../../agent-sdk-types.js";
import type { ProviderRuntimeSettings } from "../../../provider-launch-config.js";
import type { OpenCodeAgentClientDeps } from "../../opencode-agent.js";
import { buildLocalModelProfile } from "../../../../../features/models/local-model/index.js";
import { inspectLocalModel } from "../../../../../integrations/local-models/index.js";
import {
  assertOpenCodeAccountModel,
  checkedOpenCodeSession,
  openCodeAccountError,
  openCodeDirectKeyConversationUnavailable,
  openCodeDirectKeyStorage,
  openCodeManagedService,
  OPENCODE_ACCOUNT_RUNTIME_FAILED,
  OPENCODE_ACCOUNT_SERVICE_MISMATCH,
  selectedOpenCodeAccountEnv,
} from "../accounts.js";
import { mergeDirectOpenCodeKeyConfig } from "../server-manager.js";
import { OpenCodeHttpError } from "../http-error.js";
import type { OpenCodeSnapshotIdentity } from "../snapshot-link.js";
import type { V2Api } from "./api.js";
import { modelRef } from "./mapping.js";
import { waitForLocationReady } from "./readiness.js";

export function stringEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

// 2.1.2 (a517687f), config/normalize.ts, explicitly normalizes v1 local-model
// profiles and provider allowlists. Add final native policies so later authored
// policy entries cannot broaden a Amble-owned account or named-key profile.
export function v2Environment(
  settings?: ProviderRuntimeSettings,
  overlay: NodeJS.ProcessEnv = {},
  local?: OpenCodeAgentClientDeps["localModel"],
): Record<string, string> {
  const configured = { ...process.env, ...settings?.env };
  let env = selectedOpenCodeAccountEnv(configured, {
    ...overlay,
    AMBLE_DIRECT_OPENCODE_PROVIDER: configured.AMBLE_DIRECT_OPENCODE_PROVIDER,
    AMBLE_DIRECT_OPENCODE_KEY_ENV: configured.AMBLE_DIRECT_OPENCODE_KEY_ENV,
  });
  if (local) {
    const profile = buildLocalModelProfile(local.connection, local.model);
    env = {
      ...env,
      ...profile.env,
      OPENCODE_CONFIG: "",
      OPENCODE_AUTH_CONTENT: "",
      AMBLE_DIRECT_OPENCODE_PROVIDER: "",
      AMBLE_DIRECT_OPENCODE_KEY_ENV: "",
      AMBLE_OPENCODE_ACCOUNT_HOME: "",
      AMBLE_OPENCODE_ACCOUNT_SERVICE: "",
    };
  }
  const direct = configured.AMBLE_DIRECT_OPENCODE_PROVIDER;
  // Session overlays cannot replace the saved key or its provider identity.
  if (direct && !local) {
    env = {
      ...env,
      AMBLE_DIRECT_OPENCODE_PROVIDER: direct,
      AMBLE_DIRECT_OPENCODE_KEY_ENV: configured.AMBLE_DIRECT_OPENCODE_KEY_ENV,
    };
    // A login saved in a shared OpenCode store would replace this key; see openCodeDirectKeyStorage.
    if (!configured.AMBLE_OPENCODE_ACCOUNT_HOME)
      env = { ...env, ...openCodeDirectKeyStorage(configured) };
    const key = configured.AMBLE_DIRECT_OPENCODE_KEY_ENV;
    if (key) env[key] = configured[key];
    env.OPENCODE_CONFIG_CONTENT = mergeDirectOpenCodeKeyConfig(
      configured.OPENCODE_CONFIG_CONTENT,
      direct,
      key,
      stringEnv(env),
    );
  }
  const provider = local ? "local" : direct || openCodeManagedService(configured);
  if (provider) {
    const config = JSON.parse(env.OPENCODE_CONFIG_CONTENT || "{}") as Record<string, unknown>;
    if (direct && !local) {
      const providers = (config.providers ?? {}) as Record<string, Record<string, unknown>>;
      const selected = providers[direct] ?? {};
      config.providers = {
        ...providers,
        [direct]: {
          ...selected,
          settings: {
            ...((selected.settings ?? {}) as Record<string, unknown>),
            apiKey: env[configured.AMBLE_DIRECT_OPENCODE_KEY_ENV!],
          },
        },
      };
    }
    const policies = Array.isArray(config.policies) ? config.policies : [];
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      ...config,
      policies: [
        ...policies,
        { action: "provider.use", resource: "*", effect: "deny" },
        { action: "provider.use", resource: provider, effect: "allow" },
      ],
    });
  }
  return stringEnv(env);
}

export class V2Safety {
  readonly service?: string;
  readonly provider?: string;
  /** An Amble key profile whose conversations live in openCodeDirectKeyStorage. */
  readonly privateKeyStorage: boolean;
  constructor(
    readonly settings: ProviderRuntimeSettings | undefined,
    private readonly deps: OpenCodeAgentClientDeps & { logger?: Logger },
  ) {
    this.privateKeyStorage =
      !deps.localModel &&
      Boolean(settings?.env?.AMBLE_DIRECT_OPENCODE_PROVIDER) &&
      !settings?.env?.AMBLE_OPENCODE_ACCOUNT_HOME;
    this.service = deps.localModel ? undefined : openCodeManagedService(settings?.env ?? {});
    this.provider = deps.localModel
      ? "local"
      : settings?.env?.AMBLE_DIRECT_OPENCODE_PROVIDER || this.service;
    if (settings?.env?.AMBLE_OPENCODE_ACCOUNT_HOME && !this.service) throw openCodeAccountError();
  }
  /**
   * OpenCode's client throws the decoded session-not-found body for a declared 404, and wraps
   * transport and schema failures in a ClientError. Check both shapes, not just an Error cause.
   */
  isMissingSession(error: unknown): boolean {
    return isMissingSession(error);
  }
  /** A key profile cannot see conversations it saved in the shared store before private storage. */
  missingSession(error: unknown): unknown {
    return this.privateKeyStorage && this.isMissingSession(error)
      ? openCodeDirectKeyConversationUnavailable()
      : error;
  }
  env(overlay?: NodeJS.ProcessEnv) {
    return v2Environment(this.settings, overlay, this.deps.localModel);
  }
  config(config: AgentSessionConfig): AgentSessionConfig {
    if (config.provider !== "opencode")
      throw new Error("OpenCode received an invalid provider configuration");
    const model = this.deps.localModel
      ? `local/${this.deps.localModel.model.modelId}`
      : config.model;
    if (this.deps.localModel && config.model && config.model !== model)
      throw new Error("OPENCODE_ACCOUNT_SERVICE_MISMATCH: Choose the saved local model.");
    assertOpenCodeAccountModel(this.provider, model);
    return { ...config, ...(model ? { model } : {}) };
  }
  async preflight(): Promise<void> {
    const local = this.deps.localModel;
    if (!local) return;
    const result = await (this.deps.inspectLocalModel ?? inspectLocalModel)(
      local.connection,
      local.model.modelId,
      { inference: false },
    );
    if (result.status !== "ready" && result.status !== "available")
      throw new Error(
        result.diagnostic?.message ??
          "LOCAL_MODEL_UNREACHABLE: The selected model server is not reachable.",
      );
  }
  /**
   * Refuses a role or model outside this provider. A cold location first lists no agents, then a
   * default model from a provider its policy later denies, so wait (bounded) for it to load. A
   * check that cannot be completed is refused too, but is not reported as a mismatch.
   */
  async assertSelection(
    client: V2Api,
    config: AgentSessionConfig,
    current?: SessionInfo,
  ): Promise<void> {
    if (!this.provider) return;
    let refusal: string | undefined;
    try {
      await waitForLocationReady({ client, location: { directory: config.cwd } });
      refusal = await this.selectionRefusal(client, config, current);
    } catch (error) {
      this.deps.logger?.warn(
        { error: this.diagnostic(error) },
        "OpenCode role and model could not be checked",
      );
      throw new Error(
        `${OPENCODE_ACCOUNT_RUNTIME_FAILED}: OpenCode could not confirm the selected model and role. Try again.`,
        { cause: error },
      );
    }
    if (!refusal) return;
    this.deps.logger?.warn({ reason: refusal }, "OpenCode role or model refused");
    throw new Error(
      `${OPENCODE_ACCOUNT_SERVICE_MISMATCH}: Choose an available model and role from this provider.`,
      { cause: new Error(refusal) },
    );
  }
  private async selectionRefusal(
    client: V2Api,
    config: AgentSessionConfig,
    current?: SessionInfo,
  ): Promise<string | undefined> {
    const location = { directory: config.cwd };
    const mode = current?.agent ?? config.modeId ?? "build";
    const agents = await client.agent.list({ location });
    const agent = agents.data.find(
      (item) => item.id === mode && !item.hidden && item.mode !== "subagent",
    );
    if (!agent) return `role "${mode}" is not available`;
    if (agent.model && agent.model.providerID !== this.provider)
      return `role "${mode}" uses provider "${agent.model.providerID}", not "${this.provider}"`;
    const selected =
      current?.model ??
      (config.model
        ? modelRef(config.model)
        : (agent.model ?? (await client.model.default({ location })).data));
    if (!selected) return "no model is selected and there is no default model";
    if (selected.providerID !== this.provider)
      return `model provider "${selected.providerID}" is not "${this.provider}"`;
    if (this.deps.localModel && selected.id !== this.deps.localModel.model.modelId)
      return `model "${selected.id}" is not the saved local model`;
    return undefined;
  }
  /** The underlying failure for the log, with this profile's key removed. */
  private diagnostic(error: unknown): string {
    const parts: string[] = [];
    for (let item = error; item instanceof Error && parts.length < 4; item = item.cause)
      parts.push(`${item.name}: ${item.message}`);
    let text = parts.join(" <- ") || "Unknown error";
    const keyEnv = this.settings?.env?.AMBLE_DIRECT_OPENCODE_KEY_ENV;
    const key = keyEnv ? (this.settings?.env?.[keyEnv] ?? process.env[keyEnv]) : undefined;
    for (const secret of [key, this.deps.localModel?.connection.apiKey])
      if (secret) text = text.replaceAll(secret, "[redacted]");
    return text.slice(0, 500);
  }
}

function isMissingSession(error: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (isSessionNotFoundError(error)) return true;
  if (error instanceof OpenCodeHttpError) return error.status === 404;
  if (typeof error !== "object" || error === null) return false;
  if ("cause" in error) return isMissingSession((error as { cause?: unknown }).cause, depth + 1);
  return false;
}

export async function checkedV2Session(info: SessionInfo, sessionId: string, cwd: string) {
  await checkedOpenCodeSession(
    { id: info.id, directory: info.location?.directory },
    sessionId,
    cwd,
  );
}

// 2.1.2 snapshot.ts uses project.id and SHA1(realpath(git worktree)).
// location.project.canonical is the Git common root, not necessarily the selected
// worktree, so use project.directory and preserve the existing linker's exact-root guard.
export async function v2SnapshotIdentity(
  client: V2Api,
  sessionId: string,
  cwd: string,
): Promise<OpenCodeSnapshotIdentity> {
  const [session, location, vcs] = await Promise.all([
    client.session.get({ sessionID: sessionId }),
    client.location!.get({ location: { directory: cwd } }),
    client.vcs!.get({ location: { directory: cwd } }),
  ]);
  await checkedV2Session(session, sessionId, cwd);
  if (session.projectID !== location.project.id || !location.project.directory)
    throw openCodeAccountError(true);
  return {
    session: {
      id: session.id,
      directory: session.location.directory,
      projectID: session.projectID,
    },
    project: { id: location.project.id, vcs: vcs.data.provider },
    worktree: location.project.directory,
  };
}
