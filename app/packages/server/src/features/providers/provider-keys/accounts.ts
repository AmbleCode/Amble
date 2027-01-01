import { resolveHomeFolder } from "../../../server/home-folder.js";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { existsSync } from "node:fs";
import { PROVIDER_ACCOUNT_DIAGNOSTIC_CODES as CODES } from "@getpaseo/protocol/errors";
import type { ProviderAccountEntry, ProviderKeysInput } from "@getpaseo/protocol/provider-keys";
import {
  isNativeAccountProvider,
  requiresNativeAccountService,
} from "@getpaseo/protocol/native-cli-accounts";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import { DirectProviderKeys } from "./store.js";
import { managedNativeAccountProviders, nativeAccountEnvironment } from "./native-profiles.js";

interface Store {
  get(): MutableDaemonConfig;
  patch(input: MutableDaemonConfigPatch): MutableDaemonConfig;
}

/** Only native CLI login owns the credentials in these private account homes. */
export class ProviderConnections {
  constructor(
    private readonly store: Store,
    private readonly paseoHome: string,
    private readonly deps: {
      isAccountInUse?: (id: string) => boolean;
      platform?: NodeJS.Platform;
    } = {},
  ) {}

  private accounts(): ProviderAccountEntry[] {
    return Object.entries(this.store.get().providers).flatMap(([id, raw]) => {
      const profile = raw as {
        extends?: string;
        params?: {
          ambleCliAccount?: boolean;
          ambleCliAccountService?: string;
          ambleAccountTransferId?: string;
        };
        label?: string;
        enabled?: boolean;
      };
      return id.startsWith("cli-account-") &&
        typeof profile.extends === "string" &&
        isNativeAccountProvider(profile.extends) &&
        profile.params?.ambleCliAccount === true
        ? [
            {
              id,
              provider: profile.extends,
              name: profile.label ?? id,
              enabled: profile.enabled !== false,
              kind: "cli-account" as const,
              ...(profile.params.ambleCliAccountService
                ? { service: profile.params.ambleCliAccountService }
                : {}),
              ...(typeof profile.params.ambleAccountTransferId === "string"
                ? { copiedLogin: true as const }
                : {}),
            },
          ]
        : [];
    });
  }

  private removeAccount(id: string) {
    const result = (diagnostic?: string) => ({
      entries: this.accounts().slice(0, 100),
      diagnostic,
    });
    const accounts = this.accounts();
    if (!accounts.some((entry) => entry.id === id))
      return result(`${CODES.NOT_FOUND}: This account is no longer available.`);
    if (this.deps.isAccountInUse?.(id))
      return result(`${CODES.IN_USE}: Switch conversations using this account before removing it.`);
    // Retain native credentials/history so removing a profile never destroys conversations.
    try {
      this.store.patch({ removeProviders: [id] });
    } catch {
      return result(
        `${CODES.UPDATE_FAILED}: The account could not be removed. Reconnect and retry.`,
      );
    }
    return result();
  }

  private visibleAccounts(input: Exclude<ProviderKeysInput, { operation: "verify-account" }>) {
    const accounts = this.accounts();
    const expanded =
      (input.operation === "list-accounts" && input.catalogVersion === 3) ||
      (input.operation === "save-account" &&
        !!input.provider &&
        !["codex", "claude"].includes(input.provider)) ||
      ((input.operation === "edit-account" || input.operation === "remove-account") &&
        accounts.some(
          (entry) => entry.id === input.id && !["codex", "claude"].includes(entry.provider),
        ));
    return (
      expanded
        ? accounts
        : accounts.filter((entry) => entry.provider === "codex" || entry.provider === "claude")
    ).slice(0, 100);
  }

  execute(input: Exclude<ProviderKeysInput, { operation: "verify-account" }>) {
    const keys = new DirectProviderKeys(this.store);
    if (input.operation === "list-accounts") return { entries: this.visibleAccounts(input) };
    if (
      input.operation !== "save-account" &&
      input.operation !== "edit-account" &&
      input.operation !== "remove-account"
    )
      return keys.execute(input);
    const result = (diagnostic?: string) => ({
      entries: this.visibleAccounts(input),
      diagnostic,
    });
    const accounts = this.accounts();
    if (input.operation === "remove-account") {
      const removed = this.removeAccount(input.id);
      return { ...removed, entries: this.visibleAccounts(input) };
    }
    const name = input.name.trim();
    const { provider, matching } = this.accountIdentity(input, accounts, name);
    if (input.operation === "edit-account")
      return result(this.renameAccount(input.id, name, matching));
    if (!provider || !managedNativeAccountProviders(this.deps.platform).includes(provider))
      return result(
        `${CODES.UNSUPPORTED}: Native sign-in and continuation are unavailable for this provider.`,
      );
    if (requiresNativeAccountService(provider) && !input.service)
      return result(`${CODES.SERVICE_REQUIRED}: Choose the model service for this account.`);
    if (provider === "opencode" && input.service !== "openai")
      return result(`${CODES.UNSUPPORTED}: Native sign-in is unavailable for this model service.`);
    if (matching) return result(); // A retry after a lost response reuses the saved profile.
    if (accounts.length >= 100)
      return result(`${CODES.LIMIT}: Remove an account before adding another.`);
    const id = `cli-account-${randomUUID()}`;
    const accountHome = path.join(resolveHomeFolder(this.paseoHome, `${provider}-accounts`), id);
    try {
      ensurePrivateDirectory(accountHome);
      const configPath = path.join(accountHome, "config.toml");
      if (provider === "codex" && !existsSync(configPath))
        writePrivateFileAtomicSync(configPath, 'cli_auth_credentials_store = "file"\n');
      this.store.patch({
        providers: {
          [id]: {
            extends: provider,
            label: name,
            enabled: false,
            params: {
              ambleCliAccount: true,
              ...(input.service ? { ambleCliAccountService: input.service } : {}),
            },
            // Empty overrides suppress inherited API credentials; login belongs to this home.
            env: nativeAccountEnvironment(provider, accountHome, input.service),
          },
        },
      });
    } catch {
      return result(
        `${CODES.SAVE_FAILED}: The account could not be saved. Check this computer's storage and retry.`,
      );
    }
    return result();
  }

  recordNativeLogin(id: string): void {
    const entry = this.accounts().find((account) => account.id === id);
    if (!entry || !["omp", "opencode"].includes(entry.provider)) return;
    const profile = this.store.get().providers[id];
    if (!this.isManagedHome(entry, profile.env as Record<string, string> | undefined)) return;
    this.store.patch({
      providers: {
        [id]: {
          params: {
            ...(profile.params as Record<string, unknown>),
            ambleCliAccountLoginVerified: true,
          },
        },
      },
    });
  }

  private accountIdentity(
    input: Extract<ProviderKeysInput, { operation: "save-account" | "edit-account" }>,
    accounts: ProviderAccountEntry[],
    name: string,
  ) {
    const provider =
      input.operation === "save-account"
        ? (input.provider ?? "codex")
        : accounts.find((entry) => entry.id === input.id)?.provider;
    const matching = accounts.find(
      (entry) =>
        entry.provider === provider &&
        entry.name.toLowerCase() === name.toLowerCase() &&
        entry.service ===
          (input.operation === "save-account"
            ? input.service
            : accounts.find((account) => account.id === input.id)?.service),
    );
    return { provider, matching };
  }

  private renameAccount(
    id: string,
    name: string,
    matching: ProviderAccountEntry | undefined,
  ): string | undefined {
    if (!this.accounts().some((entry) => entry.id === id))
      return `${CODES.NOT_FOUND}: This account is no longer available.`;
    if (matching && matching.id !== id)
      return `${CODES.NAME_EXISTS}: An account with this name already exists.`;
    try {
      this.store.patch({ providers: { [id]: { label: name } } });
      return undefined;
    } catch {
      return `${CODES.UPDATE_FAILED}: The name could not be saved. Reconnect and retry.`;
    }
  }

  private isManagedHome(
    entry: ProviderAccountEntry,
    env: Record<string, string> | undefined,
  ): boolean {
    const variables = {
      codex: "CODEX_HOME",
      claude: "CLAUDE_CONFIG_DIR",
      gemini: "GEMINI_CLI_HOME",
      copilot: "COPILOT_HOME",
      omp: "PI_CODING_AGENT_DIR",
      opencode: "LYRE_OPENCODE_ACCOUNT_HOME",
      pi: "PI_CODING_AGENT_DIR",
    };
    const variable = variables[entry.provider];
    return (
      !!env?.[variable] &&
      path.resolve(env[variable]) ===
        path.resolve(resolveHomeFolder(this.paseoHome, `${entry.provider}-accounts`), entry.id)
    );
  }

  async verifyAccount(
    id: string,
    deps: {
      checkAuth: () => Promise<boolean>;
      refresh: () => Promise<boolean>;
      assertAuthorized?: () => void;
    },
  ) {
    const entry = this.accounts().find((account) => account.id === id);
    const result = (diagnostic?: string) => ({
      entries: this.accounts().slice(0, 100),
      ...(diagnostic ? { diagnostic } : {}),
    });
    if (!entry) return result(`${CODES.NOT_FOUND}: This account is no longer available.`);
    const profile = this.store.get().providers[id];
    const params = profile.params as Record<string, unknown> | undefined;
    if (
      !this.isManagedHome(entry, profile.env as Record<string, string> | undefined) ||
      (["omp", "opencode"].includes(entry.provider) &&
        params?.ambleCliAccountLoginVerified !== true)
    )
      return result(
        `${CODES.LOGIN_FAILED}: Complete native sign-in for this managed account before enabling it.`,
      );
    try {
      deps.assertAuthorized?.();
      if (!(await deps.checkAuth())) throw new Error(CODES.LOGIN_FAILED);
      deps.assertAuthorized?.();
      if (!this.accounts().some((account) => account.id === id)) throw new Error(CODES.NOT_FOUND);
      if (params?.ambleAccountTransferId === undefined)
        this.store.patch({ providers: { [id]: { enabled: true } } });
      if (!(await deps.refresh())) throw new Error(CODES.SAVE_FAILED);
      deps.assertAuthorized?.();
      const current = this.store.get().providers[id];
      if (!current || !this.accounts().some((account) => account.id === id))
        throw new Error(CODES.NOT_FOUND);
      this.store.patch({
        providers: {
          [id]: {
            enabled: true,
            params: {
              ...(current.params as Record<string, unknown>),
              ambleCliAccountVerified: true,
            },
            env: { ...(current.env as Record<string, string>), LYRE_NATIVE_ACCOUNT_VERIFIED: "1" },
          },
        },
      });
      return result();
    } catch {
      const current = this.store.get().providers[id];
      if (current)
        try {
          this.store.patch({
            providers: {
              [id]: {
                enabled: false,
                params: {
                  ...(current.params as Record<string, unknown>),
                  ambleCliAccountVerified: false,
                },
                env: {
                  ...(current.env as Record<string, string>),
                  LYRE_NATIVE_ACCOUNT_VERIFIED: "",
                },
              },
            },
          });
        } catch {
          /* Preserve the fixed failure even if storage rollback fails. */
        }
      return result(
        `${CODES.SAVE_FAILED}: The account could not be verified. Check sign-in and models, then retry.`,
      );
    }
  }
}
