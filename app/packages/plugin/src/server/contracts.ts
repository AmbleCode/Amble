// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PaseoApi } from "@getpaseo/client";
import type { ZodType, input as ZodInput, output as ZodOutput } from "zod";
import type { PluginRpcContract, PluginSubscriptionContract, PluginWireInput } from "../rpc.js";
import type { PluginCleanup } from "../contracts.js";
import type { ProviderRegistration } from "./provider.js";
import type { UsageSourceRegistration } from "./usage.js";
import type { PluginLifecycleRegistration } from "./lifecycle.js";
import type { PluginNotifications } from "./notifications.js";
import type { TunnelProviderRegistration } from "./tunnel.js";
import type { WorktreeManagerRegistration } from "./worktree.js";

export interface PluginIdleTaskInfo {
  name: string;
  idleForSeconds: number;
  /** ISO time of the previous finished run, or null. */
  lastRunAt: string | null;
  runCount: number;
}

export interface PluginIdleTask {
  /** Lowercase letters, digits, `-` and `_`; unique within the plugin. */
  name: string;
  /** Returns an optional one-line summary, recorded in the task's state file. */
  run(info: PluginIdleTaskInfo): void | string | Promise<void | string>;
  /** Minimum hours between runs. Values under one are raised to one. */
  intervalHours: number;
  /** Hours the host must have shown no activity first. Default 2. */
  minIdleHours?: number;
  /** "defer" (default) waits one interval after first observation. */
  firstRun?: "defer" | "immediate";
}

export interface PluginHandlerContext {
  paseo: PaseoApi;
  /** The same Amble API as `paseo`, under the product's current name; the host passes one object for both. */
  amble: PaseoApi;
}

/** Connected-account providers whose saved Amble credential a plugin may reuse. */
export type PluginIntegrationProvider =
  | "slack"
  | "microsoft-teams"
  | "discord"
  | "linear"
  | "github"
  | "notion"
  | "gitlab"
  | "jira"
  | "asana"
  | "trello"
  | "airtable"
  | "sentry"
  | "figma";

/**
 * The token stored by Settings > Integrations on this host. `connected` carries
 * the same credential the built-in link readers use; `missing` means no saved
 * account and `invalid` means the saved file could not be read.
 */
export type PluginIntegrationCredential =
  | { status: "connected"; provider: PluginIntegrationProvider; credential: string }
  | { status: "missing"; provider: PluginIntegrationProvider }
  | { status: "invalid"; provider: PluginIntegrationProvider };

export interface PluginIntegrations {
  read(provider: PluginIntegrationProvider): PluginIntegrationCredential;
  list(): readonly PluginIntegrationCredential[];
}

/** What a subscription handler receives beside its input. */
export interface PluginSubscriptionContext<Event = unknown> extends PluginHandlerContext {
  /**
   * Sends one event to this subscriber. A `Uint8Array` event travels as a binary frame; any other
   * event is JSON and must not contain a `Uint8Array`. Resolves once the event left the plugin
   * process. Events pushed after `signal` aborts are dropped.
   */
  push(event: Event): Promise<void>;
  /** Aborts when the subscriber releases, disconnects, or the plugin stops. */
  signal: AbortSignal;
}

export type PluginSettingsState<Schema extends ZodType> =
  | {
      status: "ready";
      revision: string;
      values: ZodOutput<Schema>;
    }
  | {
      status: "invalid";
      revision: string;
      error: string;
    };

export interface PluginSettings<Schema extends ZodType> {
  read(): Promise<PluginSettingsState<Schema>>;
  subscribe(listener: (state: PluginSettingsState<Schema>) => void | Promise<void>): PluginCleanup;
}

export interface PluginServerContext extends PluginLifecycleRegistration {
  /**
   * `dataDirectory` is Amble-owned persistent data, retained when this trusted plugin is removed.
   * `homeDirectory` is the Amble home, so a plugin that replaces a formerly built-in feature can
   * adopt that feature's existing on-disk data. It grants no access beyond the plugin's own
   * unsandboxed process. Undefined on older hosts.
   */
  host?: {
    productVersion: string;
    dataDirectory?: string;
    homeDirectory?: string;
    /**
     * The directory the plugin was installed from. The server bundle is evaluated from a string, so
     * this is the only way to find files shipped beside it (for example a presets folder). Undefined
     * on older hosts.
     */
    pluginDirectory?: string;
    /** Feature ids the host has handed to this plugin. Undefined on older hosts. */
    ownedFeatures?: readonly string[];
  };
  registerSettings<Schema extends ZodType>(
    definition: import("../settings.js").SettingsDefinition<Schema>,
  ): PluginSettings<Schema>;
  /**
   * Serves a subscription.
   *
   * - Returning `undefined` synchronously keeps the subscription open until `signal` aborts.
   * - Returning a `PluginCleanup` function (synchronously or from an `async` handler) keeps the
   *   subscription open until `signal` aborts, then invokes the cleanup once (or immediately if
   *   `signal` already aborted during async setup).
   * - Resolving an `async` handler to `undefined` closes the subscription cleanly; async setup
   *   that should remain open must return its cleanup function.
   * - Throwing synchronously refuses the subscription; rejecting a returned promise closes the
   *   subscription with the error.
   */
  handle<InputSchema extends ZodType, EventSchema extends ZodType>(
    contract: PluginSubscriptionContract<InputSchema, EventSchema>,
    handler: (
      input: ZodOutput<InputSchema>,
      context: PluginSubscriptionContext<PluginWireInput<ZodInput<EventSchema>>>,
    ) => void | PluginCleanup | Promise<void | PluginCleanup>,
  ): void;
  handle<InputSchema extends ZodType, OutputSchema extends ZodType>(
    contract: PluginRpcContract<InputSchema, OutputSchema>,
    handler: (
      input: ZodOutput<InputSchema>,
      context: PluginHandlerContext,
    ) => PluginWireInput<ZodInput<OutputSchema>> | Promise<PluginWireInput<ZodInput<OutputSchema>>>,
  ): void;
  /**
   * Connected accounts saved in Settings > Integrations on this host. A plugin
   * can reuse the same Linear or Jira credential the link readers use instead of
   * asking the person to configure an API key twice. Undefined on older hosts.
   */
  integrations?: PluginIntegrations;
  /**
   * Replaces secrets in text the plugin will store or upload with `[REDACTED:kind]` sentinels.
   * Best effort: a clean result is not proof of safety. Undefined on older hosts.
   */
  redactText?(text: string, options?: { extraPatterns?: readonly RegExp[] }): string;
  /**
   * Runs `run` when the host has been idle, at most once per interval (floored to one hour).
   * Needs `host.dataDirectory`; state lives under it. The first run waits one interval unless
   * `firstRun` is "immediate". Undefined on older hosts. Stops when the plugin stops.
   */
  registerIdleTask?(task: PluginIdleTask): () => void;
  registerProvider(provider: ProviderRegistration): void;
  registerUsageSource(source: UsageSourceRegistration): void;
  /**
   * Answer a request type that previous-release clients still send to the host, for a feature
   * this plugin owns. The host admits and authorizes the request first, accepts only the types
   * listed for the owner in its migrated-features table, and wraps the returned payload in the
   * matching response message. Throw to report failure.
   */
  handleLegacyMessage(
    type: string,
    handler: (input: unknown, context: PluginHandlerContext) => unknown | Promise<unknown>,
  ): void;
  registerWorktreeManager(manager: WorktreeManagerRegistration): () => void;
  registerTunnelProvider(provider: TunnelProviderRegistration): () => void;
  notifications: PluginNotifications;
}

export type PluginServerContribution = (server: PluginServerContext) => PluginCleanup;
