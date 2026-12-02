import type {
  AmbleRoutingClient,
  AmbleRoutingList,
  AmbleRoutingListSnapshot,
  AmbleRoutingUsageEntry,
  RoutingConnectionOption,
} from "./types";

export const CATALOG: RoutingConnectionOption[] = [
  {
    id: "direct-key-work",
    label: "Work key",
    kind: "key",
    serviceId: "openai",
    serviceLabel: "OpenAI",
    models: [
      { id: "gpt-5", label: "GPT-5" },
      { id: "gpt-5-mini", label: "GPT-5 mini" },
    ],
    modes: [],
  },
  {
    id: "direct-key-home",
    label: "Home key",
    kind: "key",
    serviceId: "openai",
    serviceLabel: "OpenAI",
    models: [{ id: "gpt-5", label: "GPT-5" }],
    modes: [],
  },
  {
    id: "cli-account-claude",
    label: "Claude login",
    kind: "login",
    serviceId: "claude",
    serviceLabel: "Claude",
    models: [{ id: "sonnet", label: "Sonnet" }],
    modes: [],
  },
  {
    id: "cli-account-claude-2",
    label: "Second Claude login",
    kind: "login",
    serviceId: "claude",
    serviceLabel: "Claude",
    models: [{ id: "sonnet", label: "Sonnet" }],
    modes: [],
  },
  {
    id: "direct-key-deepseek",
    label: "DeepSeek key",
    kind: "key",
    serviceId: "deepseek",
    serviceLabel: "DeepSeek",
    freeTier: true,
    models: [{ id: "chat", label: "DeepSeek Chat" }],
    modes: [],
  },
  {
    id: "direct-key-openrouter",
    label: "OpenRouter key",
    kind: "key",
    serviceId: "openrouter",
    serviceLabel: "OpenRouter",
    models: [{ id: "auto", label: "Auto" }],
    modes: [],
  },
];

/** What the host reports for an entry: its service id and credential class, from the catalog. */
export function describeConnection(entry: { id: string; providerId: string }) {
  const connection = CATALOG.find((item) => item.id === entry.providerId);
  return {
    entryId: entry.id,
    available: true,
    ...(connection
      ? {
          service: connection.serviceId,
          credentialClass:
            connection.kind === "login" ? ("subscription" as const) : ("api-key" as const),
        }
      : {}),
  };
}

export function makeSnapshot(
  overrides: Partial<AmbleRoutingListSnapshot> = {},
): AmbleRoutingListSnapshot {
  const entries = overrides.entries ?? [
    { id: "a", providerId: "direct-key-work", modelId: "gpt-5" },
    { id: "b", providerId: "cli-account-claude", modelId: "sonnet" },
    { id: "c", providerId: "direct-key-work", modelId: "gpt-5-mini" },
  ];
  return {
    revision: "r1",
    returnToTopWhenReset: true,
    connections: entries.map(describeConnection),
    ...overrides,
    entries,
  };
}

export interface FakeClient extends AmbleRoutingClient {
  saves: Array<{ list: AmbleRoutingList; expectedRevision: string }>;
  setUsage(usage: AmbleRoutingUsageEntry[]): void;
  releaseSave(): void;
}

/** A client whose save responses a test can hold and release, so ordering is deterministic. */
export function createFakeClient(options: {
  snapshot?: AmbleRoutingListSnapshot;
  loadError?: Error;
  usageError?: Error;
  usage?: AmbleRoutingUsageEntry[];
  activeEntryId?: string;
  saveError?: () => Error | null;
  manualSave?: boolean;
}): FakeClient {
  let current = options.snapshot ?? makeSnapshot();
  let usage = options.usage ?? [];
  let revision = 1;
  const pending: Array<() => void> = [];
  const saves: FakeClient["saves"] = [];
  return {
    saves,
    async getList() {
      if (options.loadError) throw options.loadError;
      return current;
    },
    async saveList(list, expectedRevision) {
      saves.push({ list, expectedRevision });
      if (options.manualSave) await new Promise<void>((resolve) => pending.push(resolve));
      const failure = options.saveError?.() ?? null;
      if (failure) throw failure;
      revision += 1;
      current = {
        ...current,
        ...list,
        revision: `r${revision}`,
        connections: list.entries.map(describeConnection),
      };
      return current;
    },
    async getUsage() {
      if (options.usageError) throw options.usageError;
      return { entries: usage, activeEntryId: options.activeEntryId };
    },
    setUsage(next) {
      usage = next;
    },
    releaseSave() {
      pending.shift()?.();
    },
  };
}
