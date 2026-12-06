// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import type {
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
  ModelCostTier,
  ProviderSnapshotEntry,
} from "@getpaseo/protocol/agent-types";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import { isRetiredHostedSelection } from "@/features/models/retired-hosted-models";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import type { DraftCommandTarget } from "@/agent-commands";
import { i18n } from "@/i18n/i18next";
import { compareMatchScores, scoreTextFields } from "@getpaseo/protocol/search/text-match";
import { filterSelectableModels } from "./model-catalog";
import { partitionProviderModels } from "./model-curation";
import {
  groupLocalModelProviders,
  reportedModelStatus,
} from "@/features/models/local-models/provider-groups";

export interface ProviderSelectionModelRow {
  /**
   * Row identity — `provider:modelId`. Used as the React key and as the row's
   * stable handle across list rebuilds. The name is historical; it has nothing
   * to do with the removed favourites feature.
   */
  favoriteKey: string;
  provider: string;
  providerLabel: string;
  modelId: string;
  modelLabel: string;
  description?: string;
  isDefault?: boolean;
  /**
   * A namespaced row group (remote models from several computers share one
   * browser) can name the provider and host whose glyph the row should draw.
   */
  iconProvider?: string;
  iconServerId?: string | null;
  iconSourceServerId?: string;
  /** A previous release, folded behind the current models. */
  legacy?: boolean;
  /** Recorded usage for this model, when the host reported it. */
  usage?: ProviderSelectorUsage;
  /** Relative price of a turn, when the provider said. */
  costTier?: ModelCostTier;
  /** ISO time the provider stops serving this model. */
  retiresAt?: string;
}

function buildModelRowKey(provider: string, modelId: string): string {
  return `${provider}:${modelId}`;
}

export type ProviderModelSelection =
  | { kind: "models"; rows: ProviderSelectionModelRow[] }
  | { kind: "loading" }
  | { kind: "error"; message: string };

export interface ProviderSelectorProvider {
  id: string;
  label: string;
  /** Source shared by named direct keys, used only to group the model browser. */
  directKeySource?: string;
  cliAccountSource?: NativeAccountProvider;
  cliAccountService?: string;
  cliAccountKey?: string;
  /** Local presentation metadata; the host derives its own switching eligibility. */
  automaticSwitchingSource?: string;
  modelSelection: ProviderModelSelection;
  /** Host-reported readiness shared with Connections, independent of selectable models. */
  reportedStatus?: string;
  reportedState?: string;
  /** Glyph identity when `id` names a namespaced group rather than a provider. */
  iconProvider?: string;
  iconServerId?: string | null;
  iconSourceServerId?: string;
  /** User-picked model IDs, in display order. Absent means the user picked none. */
  shownModels?: readonly string[];
  /** Recorded usage for this connection, when the host has one. */
  usage?: ProviderSelectorUsage;
}

/** The share a saved connection has used, when it is usable again, and when it may run out. */
export interface ProviderSelectorUsage {
  usedPct: number | null;
  backAt: string | null;
  runsOutAt?: string | null;
}

export interface ProviderSelectionState {
  provider: AgentProvider | null;
  modelId: string;
  modeId: string;
  thinkingOptionId: string;
  availableModels: AgentModelDefinition[];
  modeOptions: AgentMode[];
}

export interface ProviderSelectionReadiness {
  ok: boolean;
  reason?: string;
}

function buildModelRows(
  provider: string,
  providerLabel: string,
  models: AgentModelDefinition[],
): ProviderSelectionModelRow[] {
  return models.map((model) => ({
    favoriteKey: buildModelRowKey(provider, model.id),
    provider,
    providerLabel,
    modelId: model.id,
    modelLabel: model.label,
    description: model.description ?? model.id,
    isDefault: model.isDefault,
    ...(model.legacy ? { legacy: true } : {}),
    ...(model.costTier ? { costTier: model.costTier } : {}),
    ...(model.retiresAt ? { retiresAt: model.retiresAt } : {}),
  }));
}

/** A provider that lists no selectable models still offers one default row. */
function buildSyntheticDefaultRow(
  provider: string,
  providerLabel: string,
): ProviderSelectionModelRow {
  return {
    favoriteKey: buildModelRowKey(provider, ""),
    provider,
    providerLabel,
    modelId: "",
    modelLabel: i18n.t("providerSelection.defaultModel"),
    description: undefined,
    isDefault: true,
  };
}

function buildModelSelection(
  provider: string,
  providerLabel: string,
  models: AgentModelDefinition[] | null,
): ProviderModelSelection {
  if (models === null) {
    return { kind: "loading" };
  }
  const selectableModels = filterSelectableModels(models) ?? [];
  if (selectableModels.length === 0) {
    return { kind: "models", rows: [buildSyntheticDefaultRow(provider, providerLabel)] };
  }
  return { kind: "models", rows: buildModelRows(provider, providerLabel, selectableModels) };
}

function buildEntryModelSelection(
  entry: ProviderSnapshotEntry,
  label: string,
  isConnected = true,
): ProviderModelSelection {
  // The host lists Amble Routing even when it cannot run, so the reason is reachable. Its one
  // model must not be selectable then; the picker shows the reason and a link to Routing.
  if (entry.provider === LYRE_ROUTING_PROVIDER_ID && entry.status === "unavailable") {
    return { kind: "error", message: entry.error ?? i18n.t("ambleRouting.picker.unavailable") };
  }
  if ((entry.models?.length ?? 0) > 0) {
    return buildModelSelection(entry.provider, label, entry.models ?? null);
  }
  if (entry.status === "ready") {
    return buildModelSelection(entry.provider, label, entry.models ?? null);
  }
  if (entry.status === "loading") {
    return isConnected
      ? { kind: "loading" }
      : { kind: "error", message: i18n.t("providerSelection.readiness.hostDisconnected") };
  }
  return {
    kind: "error",
    message:
      entry.error ??
      (entry.status === "unavailable"
        ? i18n.t("providerSelection.unavailable")
        : i18n.t("providerSelection.unknownError")),
  };
}

/**
 * The order a picker lists one provider's models: those chosen in Settings first, in the order
 * they were chosen. With none chosen, current models come before previous releases. Nothing is
 * removed, so search and saved selections still find every model.
 */
function orderCuratedModels(
  selection: ProviderModelSelection,
  shownModels: readonly string[] | undefined,
): ProviderModelSelection {
  if (selection.kind !== "models") return selection;
  const { primary, folded } = partitionProviderModels(selection.rows, shownModels, "");
  return { kind: "models", rows: [...primary, ...folded] };
}

export function buildProviderSelectorProviders(input: {
  providerDefinitions: AgentProviderDefinition[];
  modelsByProvider: Map<string, AgentModelDefinition[]>;
}): ProviderSelectorProvider[] {
  return input.providerDefinitions.map((definition) => {
    const provider: ProviderSelectorProvider = {
      id: definition.id,
      label: definition.label,
      modelSelection: buildModelSelection(
        definition.id,
        definition.label,
        input.modelsByProvider.has(definition.id)
          ? (input.modelsByProvider.get(definition.id) ?? [])
          : null,
      ),
    };
    return provider;
  });
}

/** One provider in a selector, whatever its state. */
export function buildSelectorProvider(
  entry: ProviderSnapshotEntry,
  isConnected = true,
): ProviderSelectorProvider {
  const label = entry.label ?? entry.provider;
  return {
    id: entry.provider,
    label,
    modelSelection: orderCuratedModels(
      buildEntryModelSelection(entry, label, isConnected),
      entry.shownModels,
    ),
    ...(entry.shownModels ? { shownModels: entry.shownModels } : {}),
  };
}

/**
 * The providers a user can pick a model from: enabled, and installed or still being probed. The
 * provider of the picker's current choice stays whatever its state, so the selector still names
 * it. Every picker says what that choice is, or `null` for none, so none can forget it.
 */
export function buildSelectableProviderSelectorProviders(
  entries: ProviderSnapshotEntry[] | undefined,
  options: { isConnected?: boolean; selectedProvider: string | null },
): ProviderSelectorProvider[] {
  const { isConnected = true, selectedProvider } = options;
  const selectable = (entries ?? [])
    .filter(
      (entry) =>
        entry.provider === selectedProvider ||
        (entry.enabled &&
          // Amble Routing stays listed when unavailable: its row says why and links to Routing settings.
          (entry.status !== "unavailable" || entry.provider === LYRE_ROUTING_PROVIDER_ID)),
    )
    // A provider whose runtime the host never installed has nothing to choose
    // between. Its own setup surface owns install and recovery, so offering a model row here
    // would only show a failure the person cannot act on. The current choice stays named.
    .filter((entry) => entry.provider === selectedProvider || entry.notInstalled !== true);
  return groupLocalModelProviders(selectable, () => "selected-computer").map((group) => {
    const entry = group.entries[0]!;
    const label = entry.label ?? entry.provider;
    // The generated native executor's stable ID distinguishes it from the
    // managed computer provider, including on older hosts with no executor metadata.
    let icon: Pick<ProviderSelectorProvider, "iconProvider" | "iconSourceServerId"> = {};
    if (entry.remoteSourceServerId) {
      icon = /^remote-[a-f0-9]{24}-opencode$/.test(entry.provider)
        ? { iconProvider: "opencode" }
        : { iconSourceServerId: entry.remoteSourceServerId };
    }
    const selections = group.entries.map((member) =>
      orderCuratedModels(
        buildEntryModelSelection(member, member.label ?? member.provider, isConnected),
        member.shownModels,
      ),
    );
    const selection: ProviderModelSelection =
      group.entries.length > 1
        ? {
            kind: "models",
            rows: selections.flatMap((item) => (item.kind === "models" ? item.rows : [])),
          }
        : selections[0]!;
    const provider: ProviderSelectorProvider = Object.assign(
      {
        id: entry.provider,
        label,
        ...(selection.kind === "error"
          ? { reportedStatus: reportedModelStatus(group), reportedState: group.status }
          : {}),
        modelSelection:
          entry.remoteSourceServerId && selection.kind === `models`
            ? {
                kind: "models" as const,
                rows: selection.rows.map((row) => ({
                  ...row,
                  ...icon,
                })),
              }
            : selection,
      },
      icon,
    );
    if (entry.directKeySource && directKeySource(entry.directKeySource)) {
      provider.directKeySource = entry.directKeySource;
      provider.iconProvider = entry.directKeySource;
    }
    if (entry.cliAccountSource) {
      provider.cliAccountSource = entry.cliAccountSource;
      provider.cliAccountService = entry.cliAccountService;
      provider.cliAccountKey = entry.cliAccountKey;
      provider.iconProvider = entry.cliAccountSource;
    }
    return provider;
  });
}

/**
 * Presentation-only filter over the model rows a picker offers. Hidden models stay saved and
 * selectable by existing agents; only this picker's choices change. A provider left with no
 * visible rows is omitted, but a loading/error provider keeps its product state.
 */
export function filterHiddenModelRows(
  providers: ProviderSelectorProvider[],
  isHidden: (provider: string, modelId: string) => boolean,
): ProviderSelectorProvider[] {
  const visibleProviders: ProviderSelectorProvider[] = [];
  for (const provider of providers) {
    if (provider.modelSelection.kind !== "models") {
      visibleProviders.push(provider);
      continue;
    }
    const rows = provider.modelSelection.rows.filter(
      (row) => row.modelId.length === 0 || !isHidden(row.provider, row.modelId),
    );
    if (rows.length === 0) continue;
    visibleProviders.push({ ...provider, modelSelection: { kind: "models", rows } });
  }
  return visibleProviders;
}

export function getProviderModelRows(
  provider: ProviderSelectorProvider,
): ProviderSelectionModelRow[] {
  return provider.modelSelection.kind === "models" ? provider.modelSelection.rows : [];
}

export function getAllProviderModelRows(
  providers: ProviderSelectorProvider[],
): ProviderSelectionModelRow[] {
  return providers.flatMap(getProviderModelRows);
}

export function resolveSelectedModelLabel(input: {
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  isLoading: boolean;
}): string {
  const selectedProvider = input.selectedProvider.trim();
  if (isRetiredHostedSelection({ provider: input.selectedProvider, model: input.selectedModel })) {
    return i18n.t("retiredHostedModel.label");
  }
  if (!selectedProvider) {
    return input.isLoading
      ? i18n.t("providerSelection.loading")
      : i18n.t("providerSelection.selectModel");
  }

  const provider = input.providers.find(
    (entry) =>
      entry.id === selectedProvider ||
      getProviderModelRows(entry).some((row) => row.provider === selectedProvider),
  );
  if (!provider) {
    return input.isLoading
      ? i18n.t("providerSelection.loading")
      : i18n.t("providerSelection.selectModel");
  }
  if (provider.modelSelection.kind === "loading") {
    return i18n.t("providerSelection.loading");
  }
  if (provider.modelSelection.kind === "error") {
    return i18n.t("providerSelection.error");
  }
  if (provider.modelSelection.kind !== "models") {
    return i18n.t("providerSelection.selectModel");
  }

  const model = provider.modelSelection.rows.find(
    (entry) => entry.provider === selectedProvider && entry.modelId === input.selectedModel,
  );
  const selectedModel = input.selectedModel.trim();
  if (!model && selectedModel) {
    return selectedModel;
  }
  const defaultModel = provider.modelSelection.rows.find((row) => row.isDefault);
  return (
    model?.modelLabel ??
    defaultModel?.modelLabel ??
    provider.modelSelection.rows[0]?.modelLabel ??
    i18n.t("providerSelection.selectModel")
  );
}

export function buildSelectedTriggerLabel(modelLabel: string): string {
  return modelLabel;
}

/**
 * Cross-provider result rows need the provider named up front: the same model
 * label ships on several providers at once.
 */
export function buildProviderQualifiedDescription(row: ProviderSelectionModelRow): string {
  return row.description ? `${row.providerLabel} · ${row.description}` : row.providerLabel;
}

export function matchesModelSearch(
  row: ProviderSelectionModelRow,
  normalizedQuery: string,
): boolean {
  return scoreModelRow(row, normalizedQuery) !== null;
}

function getModelRowSearchFields(row: ProviderSelectionModelRow): string[] {
  return [row.modelLabel, row.modelId, row.providerLabel, row.description ?? ""];
}

export function scoreModelRow(row: ProviderSelectionModelRow, normalizedQuery: string) {
  return scoreTextFields(normalizedQuery, getModelRowSearchFields(row));
}

export function filterAndRankModelRows(
  rows: ProviderSelectionModelRow[],
  normalizedQuery: string,
): ProviderSelectionModelRow[] {
  if (!normalizedQuery) return rows;
  const scored = rows
    .map((row) => ({ row, score: scoreModelRow(row, normalizedQuery) }))
    .filter(
      (
        entry,
      ): entry is { row: ProviderSelectionModelRow; score: NonNullable<typeof entry.score> } =>
        Boolean(entry.score),
    );

  scored.sort((a, b) => {
    const cmp = compareMatchScores(a.score, b.score);
    if (cmp !== 0) return cmp;
    return a.row.modelLabel.localeCompare(b.row.modelLabel);
  });

  return scored.map((entry) => entry.row);
}

export function resolveEffectiveComposerModelId(selection: ProviderSelectionState): string {
  const selectedModelId = selection.modelId.trim();
  if (selectedModelId) {
    return selectedModelId;
  }
  return (
    selection.availableModels.find((model) => model.isDefault)?.id ??
    selection.availableModels[0]?.id ??
    ""
  );
}

// The mode picker shows the first offered mode when the selected one isn't
// offered (e.g. a remembered mode the provider no longer advertises), so the
// submitted mode must match that display. A provider with no modes gets none.
// While the provider is still loading its modes aren't known yet, so the
// selected mode is kept.
export function resolveEffectiveComposerModeId(
  selection: ProviderSelectionState,
  isModelLoading: boolean,
): string {
  const selectedModeId = selection.modeId.trim();
  if (isModelLoading) {
    return selectedModeId;
  }
  const modeIds = selection.modeOptions.map((mode) => mode.id);
  return modeIds.includes(selectedModeId) ? selectedModeId : (modeIds[0] ?? "");
}

export function resolveEffectiveComposerThinkingOptionId(
  selection: ProviderSelectionState,
  effectiveModelId: string,
): string {
  const selectedThinkingOptionId = selection.thinkingOptionId.trim();
  if (selectedThinkingOptionId) {
    return selectedThinkingOptionId;
  }

  const selectedModelDefinition =
    selection.availableModels.find((model) => model.id === effectiveModelId) ?? null;
  return selectedModelDefinition?.defaultThinkingOptionId ?? "";
}

export function buildDraftCommandTarget(input: {
  selection: ProviderSelectionState;
  cwd: string;
  effectiveModelId: string;
  effectiveThinkingOptionId: string;
  providerOptions?: Record<string, unknown>;
}): DraftCommandTarget {
  const cwd = input.cwd.trim();
  if (!cwd) {
    return { status: "needs-project" };
  }
  if (!input.selection.provider) {
    return { status: "needs-provider" };
  }

  const config = {
    provider: input.selection.provider,
    cwd,
    ...(input.selection.modeOptions.length > 0 && input.selection.modeId !== ""
      ? { modeId: input.selection.modeId }
      : {}),
    ...(input.effectiveModelId ? { model: input.effectiveModelId } : {}),
    ...(input.effectiveThinkingOptionId
      ? { thinkingOptionId: input.effectiveThinkingOptionId }
      : {}),
    ...(input.providerOptions ? { providerOptions: input.providerOptions } : {}),
  };
  return { status: "ready", config };
}

export function resolveSubmissionReadiness(input: {
  text: string;
  allowsEmptyAutoSubmit: boolean;
  providerCount: number;
  selection: {
    provider: AgentProvider | string | null;
    modelId: string;
    availableModels: readonly unknown[];
    isModelLoading: boolean;
  };
  autoSubmitConfig: { provider: string; model: string | null } | null;
  workspaceDirectory: string | null;
  isConnected: boolean;
}): ProviderSelectionReadiness {
  if (!input.allowsEmptyAutoSubmit && !input.text.trim()) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.initialPromptRequired") };
  }
  if (!input.isConnected) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.hostDisconnected") };
  }
  if (
    isRetiredHostedSelection({
      provider: input.autoSubmitConfig?.provider ?? input.selection.provider,
      model: input.autoSubmitConfig?.model ?? input.selection.modelId,
    })
  ) {
    return { ok: false, reason: i18n.t("retiredHostedModel.reason") };
  }
  if (input.providerCount === 0) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.noProviders") };
  }
  if (!(input.autoSubmitConfig?.provider ?? input.selection.provider)) {
    return { ok: false, reason: i18n.t("providerSelection.selectModel") };
  }
  if (input.selection.isModelLoading) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.modelDefaultsLoading") };
  }
  const hasSelectedModel = Boolean(input.autoSubmitConfig?.model ?? input.selection.modelId);
  if (!hasSelectedModel && input.selection.availableModels.length > 0) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.noModelAvailable") };
  }
  if (!input.workspaceDirectory) {
    return { ok: false, reason: i18n.t("providerSelection.readiness.workspaceDirectoryNotFound") };
  }
  return { ok: true };
}
