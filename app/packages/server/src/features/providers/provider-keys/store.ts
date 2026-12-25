import { createHash, randomUUID } from "node:crypto";
import type {
  ProviderApiKeyEntry as ProviderKeyEntry,
  ProviderApiKeysInput,
} from "@amble/protocol/provider-keys";
import { DIRECT_KEY_SOURCES, directKeySource } from "@amble/protocol/direct-key-sources";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@amble/protocol/messages";
import { appliedSecrets } from "../../safety/secret-redaction/index.js";

interface Store {
  get(): MutableDaemonConfig;
  patch(input: MutableDaemonConfigPatch): MutableDaemonConfig;
}
const PREFIX = "direct-key-";

interface KeyProfile {
  extends?: string;
  label?: string;
  enabled?: boolean;
  params?: {
    ambleDirectKey?: boolean;
    ambleDirectKeyProvider?: string;
    ambleDirectModelProvider?: string;
  };
  env?: Record<string, string>;
}

function firstMarker(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => value?.trim());
}

/**
 * An older key profile can lose its public `ambleDirectKey` params while keeping
 * the private markers that identify its source. Resolve that source so the key
 * stays listed and keeps its exact quota reference.
 */
function profileSource(profile: KeyProfile) {
  const explicit = profile.params?.ambleDirectKeyProvider;
  if (explicit) {
    const source = directKeySource(explicit);
    return source?.agent === profile.extends ? source : null;
  }
  const modelProvider = firstMarker(
    profile.env?.AMBLE_DIRECT_OPENCODE_PROVIDER,
    profile.env?.AMBLE_DIRECT_PI_PROVIDER,
    profile.params?.ambleDirectModelProvider,
  );
  if (modelProvider) {
    const source = DIRECT_KEY_SOURCES.find(
      (candidate) =>
        candidate.modelProvider === modelProvider && candidate.agent === profile.extends,
    );
    return source ?? null;
  }
  const source = directKeySource(profile.extends ?? "");
  return source?.agent === profile.extends ? source : null;
}

function savedKeySource(profile: KeyProfile) {
  const source = profileSource(profile);
  if (!source) return null;
  if (profile.params?.ambleDirectKey === true) return source;
  // Marker-less profiles are only keys when their credential is still present.
  return profile.env?.[source.env]?.trim() ? source : null;
}

/** Private markers are written only by this feature, including under copied ids. */
function hasDirectKeyMarker(profile: KeyProfile): boolean {
  return (
    profile.params?.ambleDirectKey === true ||
    Boolean(
      firstMarker(
        profile.env?.AMBLE_DIRECT_OPENCODE_PROVIDER,
        profile.env?.AMBLE_DIRECT_PI_PROVIDER,
      ),
    )
  );
}
function keyEnvironment(
  source: NonNullable<ReturnType<typeof directKeySource>>,
  apiKey: string,
  previous: Record<string, string> = {},
): Record<string, string> {
  // Exact-value scrub: a saved key echoed into a log or diagnostic is masked wherever it appears.
  appliedSecrets.register(apiKey);
  const env: Record<string, string> = { ...previous, [source.env]: apiKey };
  if (source.agent === "pi") {
    env.AMBLE_DIRECT_PI_PROVIDER = source.modelProvider;
    env.AMBLE_DIRECT_PI_KEY_ENV = source.env;
  }
  if (source.agent === "opencode") {
    env.AMBLE_DIRECT_OPENCODE_PROVIDER = source.modelProvider;
    env.AMBLE_DIRECT_OPENCODE_KEY_ENV = source.env;
  }
  return env;
}

function profileId(provider: string, name: string): string {
  return (
    PREFIX +
    createHash("sha256")
      .update(`${provider}\n${name.trim().toLowerCase()}`)
      .digest("hex")
      .slice(0, 24)
  );
}

/** Host-owned native agent keys. List and mutation results contain metadata only. */
export class DirectProviderKeys {
  constructor(private readonly store: Store) {}

  list(): ProviderKeyEntry[] {
    return Object.entries(this.store.get().providers)
      .flatMap(([id, raw]) => {
        const profile = raw as KeyProfile;
        if (!id.startsWith(PREFIX) && !hasDirectKeyMarker(profile)) return [];
        const source = savedKeySource(profile);
        if (!source) return [];
        return [
          {
            id,
            provider: source.id,
            name: profile.label ?? id,
            enabled: profile.enabled !== false,
          },
        ];
      })
      .slice(0, 100);
  }

  execute(input: ProviderApiKeysInput): {
    entries: ProviderKeyEntry[];
    sources?: ProviderKeyEntry["provider"][];
    diagnostic?: string;
  } {
    const response = (diagnostic?: string) => ({
      entries:
        input.catalogVersion === 2
          ? this.list()
          : this.list().filter(
              (entry) => entry.provider === "claude" || entry.provider === "codex",
            ),
      ...(input.catalogVersion === 2
        ? { sources: DIRECT_KEY_SOURCES.map((source) => source.id) }
        : {}),
      ...(diagnostic ? { diagnostic } : {}),
    });
    if (input.operation === "list") return response();
    if (input.operation === "remove") {
      if (
        !this.list().some(
          (entry) =>
            entry.id === input.id &&
            (input.catalogVersion === 2 ||
              entry.provider === "claude" ||
              entry.provider === "codex"),
        )
      )
        return response("This saved key is no longer available.");
      this.store.patch({ removeProviders: [input.id] });
      return response();
    }
    if (input.operation === "edit") {
      const entry = this.list().find((candidate) => candidate.id === input.id);
      if (!entry) return response("This saved key is no longer available.");
      if (
        this.list().some(
          (candidate) =>
            candidate.id !== input.id &&
            candidate.provider === entry.provider &&
            candidate.name.toLowerCase() === input.name.trim().toLowerCase(),
        )
      )
        return response("A key with this name already exists for this provider.");
      const existing = this.store.get().providers[input.id] as {
        env?: Record<string, string>;
        params?: Record<string, unknown>;
      };
      const source = directKeySource(entry.provider)!;
      this.store.patch({
        providers: {
          [input.id]: {
            label: input.name.trim(),
            // Restore public source metadata to a key that lost it without dropping other params.
            params: {
              ...existing.params,
              ambleDirectKey: true,
              ambleDirectKeyProvider: source.id,
              ambleDirectModelProvider: source.modelProvider,
            },
            ...(input.apiKey !== undefined
              ? { enabled: false, env: keyEnvironment(source, input.apiKey.trim(), existing.env) }
              : {}),
          },
        },
      });
      return response();
    }
    const source = directKeySource(input.provider)!;
    const matching = this.list().find(
      (entry) =>
        entry.provider === input.provider &&
        entry.name.toLowerCase() === input.name.trim().toLowerCase(),
    );
    const preferredId = profileId(input.provider, input.name);
    const id =
      matching?.id ??
      (this.store.get().providers[preferredId] ? `${PREFIX}${randomUUID()}` : preferredId);
    const existing = this.store.get().providers[id] as
      | { params?: { ambleDirectKey?: boolean } }
      | undefined;
    if (!existing && this.list().length >= 100)
      return response("Remove a saved key before adding another.");
    if (existing && existing.params?.ambleDirectKey !== true)
      return response("This name conflicts with another provider profile.");
    this.store.patch({
      providers: {
        [id]: {
          extends: source.agent,
          label: input.name.trim(),
          enabled: false,
          params: {
            ambleDirectKey: true,
            ambleDirectKeyProvider: source.id,
            ambleDirectModelProvider: source.modelProvider,
          },
          env: keyEnvironment(source, input.apiKey.trim()),
        },
      },
    });
    return response();
  }
}
