import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";

export interface WorkspaceChoice {
  id: string;
  label: string;
  cwd: string;
}
export interface ModelChoice {
  provider: AgentProvider;
  model: string;
  label: string;
  sourceServerId?: string;
  sourceProvider?: string;
}
export interface HostFixture {
  workspaces: WorkspaceChoice[];
  models: ModelChoice[];
  generation: number;
  client: DaemonClient;
}

/** A saved remote binding is eligible only while its source-side provider/model is selectable. */
export function sourceModelReady(
  model: ModelChoice,
  source: HostFixture | null | undefined,
): boolean {
  if (!source || !model.sourceProvider || !model.sourceServerId) return false;
  return source.models.some(
    (entry) =>
      !entry.sourceServerId &&
      entry.provider === model.sourceProvider &&
      entry.model === model.model,
  );
}

type Workspaces = Awaited<ReturnType<DaemonClient["fetchWorkspaces"]>>;
type Providers = Awaited<ReturnType<DaemonClient["getProvidersSnapshot"]>>;
type Config = Awaited<ReturnType<DaemonClient["getDaemonConfig"]>> | null;

/** Read at most 1,000 authorized workspaces; never silently omit a later page. */
export async function listFixtureWorkspaces(client: {
  fetchWorkspaces(options: { page: { limit: number; cursor?: string } }): Promise<Workspaces>;
}): Promise<Workspaces> {
  let page = await client.fetchWorkspaces({ page: { limit: 200 } });
  const entries = [...page.entries];
  for (let pageNumber = 1; page.pageInfo.hasMore && pageNumber < 5; pageNumber += 1) {
    const cursor = page.pageInfo.nextCursor;
    if (!cursor) throw new Error("WORKSPACE_LIST_INCOMPLETE");
    page = await client.fetchWorkspaces({ page: { limit: 200, cursor } });
    entries.push(...page.entries);
  }
  if (page.pageInfo.hasMore) throw new Error("WORKSPACE_LIST_LIMIT");
  return { ...page, entries: [...new Map(entries.map((entry) => [entry.id, entry])).values()] };
}

function remoteBinding(
  provider: string,
  override: unknown,
): {
  isRemote: boolean;
  sourceServerId?: string;
  sourceProviders: Map<string, string>;
} {
  const candidate = override as
    | { extends?: unknown; remoteModels?: unknown; remoteModel?: unknown }
    | undefined;
  const isRemote = provider.startsWith("remote-") || candidate?.extends === "remote";
  if (!isRemote) return { isRemote: false, sourceProviders: new Map() };
  const raw = candidate?.remoteModels ?? (candidate?.remoteModel ? [candidate.remoteModel] : []);
  if (!Array.isArray(raw)) return { isRemote: true, sourceProviders: new Map() };
  const refs = raw.flatMap((value: unknown) => {
    if (!value || typeof value !== "object") return [];
    const ref = value as { sourceServerId?: unknown; provider?: unknown; model?: unknown };
    if (
      typeof ref.sourceServerId !== "string" ||
      !ref.sourceServerId ||
      typeof ref.provider !== "string" ||
      !ref.provider ||
      typeof ref.model !== "string" ||
      !ref.model
    )
      return [];
    return [{ sourceServerId: ref.sourceServerId, provider: ref.provider, model: ref.model }];
  });
  const sources = new Set(refs.map((ref) => ref.sourceServerId));
  const sourceProviders = new Map<string, string>();
  const ambiguousModels = new Set<string>();
  for (const ref of refs) {
    const previous = sourceProviders.get(ref.model);
    if (previous && previous !== ref.provider) ambiguousModels.add(ref.model);
    sourceProviders.set(ref.model, ref.provider);
  }
  for (const model of ambiguousModels) sourceProviders.delete(model);
  return {
    isRemote: true,
    ...(sources.size === 1 ? { sourceServerId: refs[0].sourceServerId } : {}),
    sourceProviders,
  };
}

/** Build options only from host-listed workspaces and ready/selectable models. */
export function buildHostFixture(input: {
  client: DaemonClient;
  generation: number;
  workspaces: Workspaces;
  providers: Providers;
  config: Config;
}): HostFixture {
  const models: ModelChoice[] = [];
  for (const entry of input.providers.entries) {
    if (!entry.enabled || entry.status !== "ready") continue;
    const binding = remoteBinding(entry.provider, input.config?.config.providers[entry.provider]);
    if (binding.isRemote && !binding.sourceServerId) continue;
    for (const model of entry.models ?? []) {
      if (model.isSelectable === false) continue;
      const sourceProvider = binding.sourceProviders.get(model.id);
      if (binding.isRemote && !sourceProvider) continue;
      models.push({
        provider: entry.provider,
        model: model.id,
        label: `${entry.label ?? entry.provider} / ${model.label ?? model.id}${binding.sourceServerId ? " (remote)" : ""}`,
        ...(binding.sourceServerId ? { sourceServerId: binding.sourceServerId } : {}),
        ...(sourceProvider ? { sourceProvider } : {}),
      });
    }
  }
  return {
    client: input.client,
    generation: input.generation,
    workspaces: input.workspaces.entries.map((workspace) => ({
      id: workspace.id,
      label: `${workspace.projectDisplayName} / ${workspace.title || workspace.name}`,
      cwd: workspace.workspaceDirectory ?? workspace.projectRootPath,
    })),
    models,
  };
}
