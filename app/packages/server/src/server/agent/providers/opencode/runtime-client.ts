// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";
import type {
  AgentClient,
  AgentClientInstallation,
  AgentSessionConfig,
  AgentLaunchContext,
  AgentCreateSessionOptions,
  AgentResumeSessionOptions,
  AgentPersistenceHandle,
  FetchCatalogOptions,
  ProviderRefreshContext,
  ListImportableSessionsOptions,
  ImportProviderSessionInput,
  ImportProviderSessionContext,
} from "../../agent-sdk-types.js";
import {
  createProviderEnvSpec,
  resolveProviderLaunch,
  type ProviderRuntimeSettings,
} from "../../provider-launch-config.js";
import { execCommand } from "../../../../utils/spawn.js";
import { OpenCodeAgentClient } from "../opencode-agent.js";
import type { OpenCodeV2AgentClient } from "./v2/agent.js";
import { resolveExternalOpenCodeServer } from "./v2/external-server.js";
import { selectOpenCodeService } from "./v2/service-selection.js";
import { openCodeV2Diagnostic } from "./v2-diagnostic.js";
import { formatProviderDiagnosticError } from "../diagnostic-utils.js";
import type {
  NativeAccountSetup,
  NativeAccountSetupInput,
} from "../../../../features/providers/provider-setup/index.js";
import { OPENCODE_ACCOUNT_AUTH_UNVERIFIED } from "../../../../features/providers/provider-setup/index.js";
import { createCliInstallation } from "../cli-installation.js";

const OPENCODE_INSTALL_URL = "https://opencode.ai/docs/";
// Agents share a long-lived OpenCode server, and this client keeps the protocol it chose for the
// version it found. Neither changes until the daemon restarts.
const OPENCODE_UPDATED =
  "OpenCode is updated. Restart the Amble daemon to use the new version; agents keep the running OpenCode server until then.";

// Keep the minimum aligned with the SDK and binary exercised by CI.
const MINIMUM_V2: readonly [number, number] = [0, 10];
const VERSION_PATTERN = /^(?:opencode\s+)?v?(\d+)\.(\d+)\.(\d+)(?:[-+][\w.-]+)?$/i;

export function openCodeMajorVersion(output: string): 1 | 2 {
  const version = output.trim().match(VERSION_PATTERN);
  if (!version) return 1;
  if (version[1] === "1") return 1;
  if (version[1] === "2") {
    const [minimumMinor, minimumPatch] = MINIMUM_V2;
    const minor = Number(version[2]);
    const patch = Number(version[3]);
    if (minor < minimumMinor || (minor === minimumMinor && patch < minimumPatch))
      throw new Error(
        `OpenCode ${version[1]}.${version[2]}.${version[3]} is too old for this Amble integration. Update OpenCode to 2.${minimumMinor}.${minimumPatch} or newer, then refresh the provider in Amble.`,
      );
    return 2;
  }
  throw new Error(
    `Unsupported OpenCode major version ${version[1]}; supported versions are 1 and 2`,
  );
}

export type OpenCodeRuntimeClientOptions = NonNullable<
  ConstructorParameters<typeof OpenCodeAgentClient>[2]
>;

// Selection belongs to the configured client, which provider reload replaces.
export class OpenCodeRuntimeClient implements AgentClient {
  readonly provider = "opencode";
  readonly capabilities;
  readonly resolveCreateConfig;
  readonly isCreateConfigUnattended;
  private selected: Promise<OpenCodeAgentClient | OpenCodeV2AgentClient> | null = null;
  private legacySelected = false;
  private readonly legacy: OpenCodeAgentClient;
  readonly installation: AgentClientInstallation;
  constructor(
    private readonly logger: Logger,
    private readonly settings?: ProviderRuntimeSettings,
    private readonly options: OpenCodeRuntimeClientOptions = {},
  ) {
    this.legacy = new OpenCodeAgentClient(logger, settings, options);
    this.capabilities = this.legacy.capabilities;
    this.resolveCreateConfig = this.legacy.resolveCreateConfig;
    this.isCreateConfigUnattended = this.legacy.isCreateConfigUnattended;
    // OpenCode's update source depends on its channel and install method, which only the binary
    // knows, so it has no update check here.
    this.installation = createCliInstallation({
      name: "OpenCode",
      defaultBinary: "opencode",
      runtimeSettings: settings,
      installUrl: OPENCODE_INSTALL_URL,
      versionLabel: (output) =>
        output
          .split("\n")[0]
          ?.trim()
          .replace(/^opencode\s+/i, "") || undefined,
      update: { args: ["upgrade"], successMessage: OPENCODE_UPDATED },
    });
  }
  private selectService() {
    return selectOpenCodeService({
      explicit: resolveExternalOpenCodeServer({ ...globalThis.process.env, ...this.settings?.env }),
      env: this.settings?.env,
    });
  }
  private client(): Promise<OpenCodeAgentClient | OpenCodeV2AgentClient> {
    this.selected ??= (async () => {
      const selection = await this.selectService();
      if (selection.kind !== "owned") {
        const { OpenCodeV2AgentClient } = await import("./v2/agent.js");
        return new OpenCodeV2AgentClient({
          logger: this.logger,
          settings: this.settings,
          ...this.options,
          selection,
        });
      }
      let output: string;
      try {
        const launch = await resolveProviderLaunch({
          commandConfig: this.settings?.command,
          defaultBinary: "opencode",
        });
        const result = await execCommand(launch.command, [...launch.args, "--version"], {
          ...createProviderEnvSpec({ runtimeSettings: this.settings }),
          timeout: 5_000,
        });
        output = result.stdout;
      } catch (error) {
        if (error && typeof error === "object" && "killed" in error && error.killed === true)
          throw new Error(
            "OPENCODE_VERSION_UNVERIFIED: OpenCode did not finish its version check. Check again before starting a session.",
            { cause: error },
          );
        // Version discovery is additive: legacy wrappers need not support --version.
        this.selected = null;
        this.legacySelected = true;
        return this.legacy;
      }
      if (!VERSION_PATTERN.test(output.trim())) this.selected = null;
      if (openCodeMajorVersion(output) === 1) {
        this.legacySelected = true;
        return this.legacy;
      }
      const { OpenCodeV2AgentClient } = await import("./v2/agent.js");
      return new OpenCodeV2AgentClient({
        ...this.options,
        logger: this.logger,
        settings: this.settings,
        selection,
      });
    })().catch((error: unknown) => {
      // A failed probe must not poison refresh after the user updates the binary.
      this.selected = null;
      throw error;
    });
    return this.selected;
  }
  async isAvailable() {
    const selection = await this.selectService();
    if (selection.kind !== "owned") return true;
    return this.legacy.isAvailable();
  }
  async checkInstallation() {
    return this.legacy.checkInstallation();
  }
  async getDiagnostic() {
    const selection = await this.selectService();
    if (selection.kind !== "owned")
      return { diagnostic: `OpenCode server: ${selection.server.url}` };
    if (this.settings?.env?.AMBLE_OPENCODE_ACCOUNT_HOME) return this.legacy.getDiagnostic();
    try {
      const client = await this.client();
      return client === this.legacy
        ? this.legacy.getDiagnostic()
        : openCodeV2Diagnostic(this.settings);
    } catch (error) {
      return { diagnostic: formatProviderDiagnosticError("OpenCode", error) };
    }
  }
  async warm(signal?: AbortSignal) {
    signal?.throwIfAborted();
    const client: AgentClient = await this.client();
    signal?.throwIfAborted();
    await client.warm?.(signal);
  }
  createNativeAccountSetup(input: NativeAccountSetupInput): NativeAccountSetup | undefined {
    if (
      this.options.localModel ||
      (input.service && (input.service !== "openai" || !input.openUrl))
    )
      return undefined;
    let closed = false;
    let active: NativeAccountSetup | undefined;
    let selecting: Promise<NativeAccountSetup | undefined> | undefined;
    const setup = () => {
      selecting ??= this.client().then((client: AgentClient) => {
        if (closed) return undefined;
        active = client.createNativeAccountSetup?.(input);
        return active;
      });
      return selecting;
    };
    const execute = async (action: "check" | "login") => {
      if (closed) throw new Error("PROVIDER_SETUP_CLOSED");
      const selected = await setup();
      if (closed) throw new Error("PROVIDER_SETUP_CLOSED");
      const status = await (selected?.[action]() ??
        Promise.resolve({
          auth: "unknown" as const,
          diagnosticCode: OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
        }));
      if (closed) throw new Error("PROVIDER_SETUP_CLOSED");
      return status;
    };
    return {
      check: () => execute("check"),
      login: () => execute("login"),
      cancel: async () => {
        closed = true;
        await active?.cancel();
      },
    };
  }
  async createSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ) {
    return (await this.client()).createSession(config, launch, options);
  }
  async resumeSession(
    handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
    launch?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ) {
    return (await this.client()).resumeSession(handle, config, launch, options);
  }
  async fetchCatalog(options: FetchCatalogOptions, context?: ProviderRefreshContext) {
    if (options.force) await this.reprobeLegacySelection();
    return (await this.client()).fetchCatalog(options, context);
  }
  // Updating the binary does not change provider config, so the client survives it. A forced
  // refresh re-probes a v1 pick so a 1.x to 2.x update takes effect without a daemon restart.
  // A v2 pick owns live sessions and stays.
  private async reprobeLegacySelection() {
    const current = this.selected;
    if (!current) return;
    const client = await current.catch(() => null);
    if (client === this.legacy && this.selected === current) this.selected = null;
  }
  async listCommands(config: AgentSessionConfig) {
    return (await this.client()).listCommands(config);
  }
  async listControls(config: AgentSessionConfig) {
    return (await this.client()).listControls(config);
  }
  async listImportableSessions(options?: ListImportableSessionsOptions) {
    return (await this.client()).listImportableSessions(options);
  }
  async importSession(input: ImportProviderSessionInput, context: ImportProviderSessionContext) {
    return (await this.client()).importSession(input, context);
  }
  async archiveNativeSession(handle: AgentPersistenceHandle) {
    const client = await this.client();
    if (client instanceof OpenCodeAgentClient) await client.archiveNativeSession(handle);
  }
  async unarchiveNativeSession(handle: AgentPersistenceHandle) {
    const client = await this.client();
    if (client instanceof OpenCodeAgentClient) await client.unarchiveNativeSession(handle);
  }
  async shutdown() {
    const selected = await this.selected?.catch(() => null);
    if (this.legacySelected) await this.legacy.shutdown();
    if (selected && selected !== this.legacy) await selected.shutdown();
  }
}
