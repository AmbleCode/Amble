// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AutomaticKeySelection } from "@getpaseo/protocol/automatic-key-selection";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import type {
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
  ProviderOptions,
  ProviderSnapshotEntry,
} from "@getpaseo/protocol/agent-types";
import { buildProviderDefinitions } from "@/utils/provider-definitions";
import {
  buildSelectableProviderSelectorProviders,
  filterHiddenModelRows,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { isModelHidden, useModelVisibilityStore } from "@/stores/model-visibility-store";
import { useSyncHostHiddenModels } from "@/features/models/model-visibility";
import { filterSelectableModels, findModelByReference } from "@/provider-selection/model-catalog";
import { OptimisticFormPreferences } from "@/create-agent-preferences/optimistic-preferences";
import { applyAgentProfilePreferences } from "@/create-agent-preferences/preferences";
import { useProvidersSnapshot } from "./use-providers-snapshot";
import { useRetiredModelRemapNotice } from "@/features/models/model-retirement-notice";
import { useDraftKeyOrder } from "@/features/connections/direct-provider-connections/computer-order/index";
import { useHostFeature } from "@/runtime/host-features";
import { withConnectionSwitchingSelection } from "@getpaseo/protocol/connection-switching";
import {
  useFormPreferences,
  mergeProviderPreferences,
  type FormPreferences,
} from "./use-form-preferences";
import {
  resolveAgentForm,
  resolveEffectiveModel,
  normalizeSelectedModelId,
  resolveDefaultModelId,
  mergeSelectedComposerPreferences,
  buildProviderDefinitionMap,
  buildProviderDefinitionMapForStatuses,
  RESOLVABLE_PROVIDER_STATUSES,
  SELECTABLE_PROVIDER_STATUSES,
  type FormInitialValues,
  type FormState,
  type ProviderModelsByProvider,
  remapRetiredModelId,
} from "@/provider-selection/resolve-agent-form";
import { openAgentForm, type AgentFormCatalog } from "@/provider-selection/agent-form-store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { applyConnectionUsage, useConnectionUsage } from "@/usage/connection-usage";
import type { MaterializedAgentProfile } from "@/agent-profiles";

export type { FormInitialValues } from "@/provider-selection/resolve-agent-form";

function reportPreferenceSaveFailure(): void {
  // Draft selection already belongs to the reducer. Persistence failure must
  // not escape as an unhandled rejection or log storage paths/contents.
  console.warn("[useAgentFormState] LYRE_PREFERENCES_SAVE_UNAVAILABLE");
}

export interface UseAgentFormStateOptions {
  serverId: string | null;
  workingDir: string;
  initialValues?: FormInitialValues;
  isVisible?: boolean;
  isCreateFlow?: boolean;
}

export interface UseAgentFormStateResult {
  selectedServerId: string | null;
  autoKeyFailover: boolean;
  setAutoKeyFailoverFromUser: (enabled: boolean) => void;
  keyOrder: string[];
  keySelection?: AutomaticKeySelection;
  setKeySelectionFromUser?: (source: string, ids: string[]) => Promise<void>;
  setKeyOrderFromUser?: (ids: string[]) => Promise<void>;
  selectedProvider: AgentProvider | null;
  /** The provider as it is now, which a render may not have reached yet. */
  getSelectedProvider: () => AgentProvider | null;
  selectedMode: string;
  setModeFromUser: (modeId: string) => void;
  selectedModel: string;
  setModelFromUser: (modelId: string) => void;
  selectedThinkingOptionId: string;
  setThinkingOptionFromUser: (thinkingOptionId: string, retainedOptions?: ProviderOptions) => void;
  selectedSystemPrompt: string;
  workingDir: string;
  providerDefinitions: AgentProviderDefinition[];
  providerDefinitionMap: Map<AgentProvider, AgentProviderDefinition>;
  agentDefinition?: AgentProviderDefinition;
  allProviderEntries?: ProviderSnapshotEntry[];
  modeOptions: AgentMode[];
  availableModels: AgentModelDefinition[];
  allProviderModels: Map<string, AgentModelDefinition[]>;
  modelSelectorProviders: ProviderSelectorProvider[];
  isAllModelsLoading: boolean;
  isProviderModelsRefreshing: boolean;
  availableThinkingOptions: NonNullable<AgentModelDefinition["thinkingOptions"]>;
  isModelLoading: boolean;
  modelError: string | null;
  refreshProviderModels: (provider?: AgentProvider) => void;
  refetchProviderModelsIfStale: () => void;
  /** `false` when the provider is unknown or not ready. */
  setProviderAndModelFromUser: (provider: AgentProvider, modelId: string) => boolean;
  applyProfileFromUser: (
    profile: MaterializedAgentProfile,
    options?: { persistPreferences?: boolean; requireExactModel?: boolean },
  ) => boolean | void;
  clearProviderSelectionFromUser: () => void;
  workingDirIsEmpty: boolean;
  persistFormPreferences: () => Promise<void>;
}

const EMPTY_CATALOG: AgentFormCatalog = {
  selectableProviders: new Map(),
  models: new Map(),
  providerPreferences: () => undefined,
};

function resolveSelectedProviderModes(input: {
  selectedEntry: ProviderSnapshotEntry | null;
  provider: AgentProvider | null;
  providerDefinitionMap: Map<AgentProvider, AgentProviderDefinition>;
}): AgentMode[] {
  const { selectedEntry, provider, providerDefinitionMap } = input;
  if (selectedEntry?.modes && selectedEntry.modes.length > 0) {
    return selectedEntry.modes;
  }
  if (provider) {
    return providerDefinitionMap.get(provider)?.modes ?? [];
  }
  return [];
}

function buildAllProviderModels(
  snapshotEntries: ProviderSnapshotEntry[] | undefined,
): Map<string, AgentModelDefinition[]> {
  const map = new Map<string, AgentModelDefinition[]>();
  for (const entry of snapshotEntries ?? []) {
    map.set(entry.provider, filterSelectableModels(entry.models ?? []) ?? []);
  }
  return map;
}

function buildProviderModelsByProvider(
  snapshotEntries: ProviderSnapshotEntry[] | undefined,
): ProviderModelsByProvider {
  const map: ProviderModelsByProvider = new Map();
  for (const entry of snapshotEntries ?? []) {
    map.set(
      entry.provider,
      entry.status === "ready"
        ? entry.models === undefined
          ? null
          : filterSelectableModels(entry.models)
        : null,
    );
  }
  return map;
}

async function persistProviderPreferences(input: {
  provider: AgentProvider;
  formState: FormState;
  availableModels: AgentModelDefinition[] | null;
  updatePreferences: (
    updates: Partial<FormPreferences> | ((current: FormPreferences) => FormPreferences),
  ) => Promise<FormPreferences>;
}): Promise<void> {
  const { provider, formState, availableModels, updatePreferences } = input;
  const resolvedModel = resolveEffectiveModel(availableModels, formState.model);
  const modelId = resolvedModel?.id ?? formState.model;
  await updatePreferences((current) =>
    mergeProviderPreferences({
      preferences: current,
      provider,
      updates: {
        model: modelId || undefined,
        mode: formState.modeId || undefined,
        ...(modelId && formState.thinkingOptionId
          ? { thinkingByModel: { [modelId]: formState.thinkingOptionId } }
          : {}),
      },
    }),
  );
}

/** Whether the model list is still being resolved for a connected, healthy provider. */
function resolveModelSelectionLoading(input: {
  isConnected: boolean;
  selectedProviderHasError: boolean;
  resolutionStatus: string;
  snapshotIsLoading: boolean;
  selectedProviderIsLoading: boolean;
}): boolean {
  if (!input.isConnected || input.selectedProviderHasError) return false;
  return (
    input.resolutionStatus === "pending" ||
    input.snapshotIsLoading ||
    input.selectedProviderIsLoading
  );
}

/** The snapshot entry for the selected provider, when there is one. */
function selectSnapshotEntry<T extends { provider: string }>(
  entries: readonly T[] | undefined,
  provider: string | null | undefined,
): T | null {
  if (!provider) return null;
  return entries?.find((entry) => entry.provider === provider) ?? null;
}

/** Clears a local override once the persisted preference catches up with it. */
function usePreferenceOverlayReconciliation(input: {
  preferences: FormPreferences;
  autoKeyFailoverOverride: boolean | null;
  keyOrderOverride: string[] | null;
  setAutoKeyFailoverOverride: (value: boolean | null) => void;
  setKeyOrderOverride: (value: string[] | null) => void;
}): void {
  const {
    preferences,
    autoKeyFailoverOverride,
    keyOrderOverride,
    setAutoKeyFailoverOverride,
    setKeyOrderOverride,
  } = input;
  useEffect(() => {
    if (autoKeyFailoverOverride === preferences.autoKeyFailover) {
      setAutoKeyFailoverOverride(null);
    }
  }, [autoKeyFailoverOverride, preferences.autoKeyFailover, setAutoKeyFailoverOverride]);
  useEffect(() => {
    if (
      keyOrderOverride &&
      JSON.stringify(keyOrderOverride) === JSON.stringify(preferences.keyOrder)
    ) {
      setKeyOrderOverride(null);
    }
  }, [keyOrderOverride, preferences.keyOrder, setKeyOrderOverride]);
}

/** Says once that the model a draft or preference saved has retired and its replacement is in use. */
function useSavedModelRemapNotice(input: {
  isCreateFlow: boolean;
  isPreferencesLoading: boolean;
  provider: AgentProvider | null;
  savedModel: string | null | undefined;
  preferences: FormPreferences;
  availableModels: AgentModelDefinition[] | null;
}): void {
  const { isCreateFlow, isPreferencesLoading, provider, savedModel, preferences, availableModels } =
    input;
  const active = isCreateFlow && !isPreferencesLoading;
  const reference =
    savedModel?.trim() ||
    (provider ? preferences.providerPreferences?.[provider]?.model : "") ||
    "";
  const remap = remapRetiredModelId(availableModels, reference);
  useRetiredModelRemapNotice(active && remap.from ? { from: remap.from, to: remap.modelId } : null);
}

export function useAgentFormState(options: UseAgentFormStateOptions): UseAgentFormStateResult {
  const { serverId, initialValues, workingDir, isVisible = true, isCreateFlow = true } = options;

  const { preferences, isLoading: isPreferencesLoading, updatePreferences } = useFormPreferences();
  const [autoKeyFailoverOverride, setAutoKeyFailoverOverride] = useState<boolean | null>(null);
  const autoKeyFailover = autoKeyFailoverOverride ?? preferences.autoKeyFailover === true;
  const keyOrderSupported = useHostFeature(serverId, "providerKeyOrder");
  const keySelectionSupported = useHostFeature(serverId, "providerKeySelection");
  const keySelection =
    keySelectionSupported && serverId ? preferences.keySelectionByHost?.[serverId] : undefined;
  const [keyOrderOverride, setKeyOrderOverride] = useState<string[] | null>(null);
  const { keyOrder, perChat: keyOrderPerChat } = useDraftKeyOrder({
    serverId,
    supported: keyOrderSupported,
    override: keyOrderOverride,
    saved: preferences.keyOrder,
    save: updatePreferences,
  });
  const preferenceOverlayRef = useRef(new OptimisticFormPreferences(preferences));

  useEffect(() => {
    preferenceOverlayRef.current.reconcile(preferences);
  }, [preferences]);
  usePreferenceOverlayReconciliation({
    preferences,
    autoKeyFailoverOverride,
    keyOrderOverride,
    setAutoKeyFailoverOverride,
    setKeyOrderOverride,
  });

  const updateCurrentPreferences = useCallback(
    async (
      updates: Partial<FormPreferences> | ((current: FormPreferences) => FormPreferences),
    ): Promise<FormPreferences> => {
      const pendingId = preferenceOverlayRef.current.begin(updates);
      try {
        const persisted = await updatePreferences(updates);
        preferenceOverlayRef.current.commit(pendingId, persisted);
        return persisted;
      } catch (error) {
        preferenceOverlayRef.current.reject(pendingId);
        throw error;
      }
    },
    [updatePreferences],
  );
  const setAutoKeyFailoverFromUser = useCallback(
    (enabled: boolean) => {
      setAutoKeyFailoverOverride(enabled);
      void updateCurrentPreferences({ autoKeyFailover: enabled }).catch(() => {
        setAutoKeyFailoverOverride((current) => (current === enabled ? null : current));
      });
    },
    [updateCurrentPreferences],
  );
  const setKeyOrderFromUser = useCallback(
    async (ids: string[]) => {
      setKeyOrderOverride(ids);
      if (keyOrderPerChat) return;
      try {
        await updateCurrentPreferences({ keyOrder: ids });
      } catch (error) {
        setKeyOrderOverride((current) => (current === ids ? null : current));
        throw error;
      }
    },
    [keyOrderPerChat, updateCurrentPreferences],
  );
  const setKeySelectionFromUser = useCallback(
    async (source: string, ids: string[]) => {
      if (!serverId || !keySelectionSupported) throw new Error("Account selection unavailable");
      await updateCurrentPreferences((current) => ({
        ...current,
        keySelectionByHost: {
          ...current.keySelectionByHost,
          [serverId]: withConnectionSwitchingSelection(
            current.keySelectionByHost?.[serverId],
            source,
            ids,
          ),
        },
      }));
    },
    [serverId, keySelectionSupported, updateCurrentPreferences],
  );

  // The store reads what the host offers when a command runs; each render publishes the latest.
  const catalogRef = useRef<AgentFormCatalog>(EMPTY_CATALOG);
  const [formStore] = useState(() => openAgentForm(() => catalogRef.current));
  const { form: formState, resolution } = useSyncExternalStore(
    formStore.subscribe,
    formStore.getState,
    formStore.getState,
  );
  const dispatch = formStore.dispatch;

  const {
    entries: snapshotEntries,
    isLoading: snapshotIsLoading,
    isRefreshing: snapshotIsRefreshing,
    error: snapshotError,
    refresh: refreshSnapshot,
    refetchIfStale: refetchSnapshotIfStale,
  } = useProvidersSnapshot(serverId, { cwd: workingDir });

  const isConnected = useHostRuntimeIsConnected(serverId ?? "");

  const allProviderEntries = useMemo(() => snapshotEntries ?? [], [snapshotEntries]);
  const snapshotProviderDefinitions = useMemo(
    () => buildProviderDefinitions(snapshotEntries),
    [snapshotEntries],
  );
  const snapshotProviderDefinitionMap = useMemo(
    () => buildProviderDefinitionMap(snapshotProviderDefinitions),
    [snapshotProviderDefinitions],
  );
  const snapshotResolvableProviderDefinitionMap = useMemo(
    () =>
      buildProviderDefinitionMapForStatuses({
        snapshotEntries,
        providerDefinitions: snapshotProviderDefinitions,
        statuses: RESOLVABLE_PROVIDER_STATUSES,
      }),
    [snapshotEntries, snapshotProviderDefinitions],
  );
  const snapshotSelectableProviderDefinitionMap = useMemo(() => {
    return buildProviderDefinitionMapForStatuses({
      snapshotEntries,
      providerDefinitions: snapshotProviderDefinitions,
      statuses: SELECTABLE_PROVIDER_STATUSES,
    });
  }, [snapshotEntries, snapshotProviderDefinitions]);
  const snapshotAllProviderModels = useMemo(
    () => buildAllProviderModels(snapshotEntries),
    [snapshotEntries],
  );
  const snapshotProviderModelsByProvider = useMemo(
    () => buildProviderModelsByProvider(snapshotEntries),
    [snapshotEntries],
  );
  useSyncHostHiddenModels(serverId || null);
  const hiddenModelsByScope = useModelVisibilityStore((state) => state.hiddenByScope);
  const connectionUsage = useConnectionUsage(serverId);
  const snapshotModelSelectorProviders = useMemo(() => {
    const providers = applyConnectionUsage(
      buildSelectableProviderSelectorProviders(snapshotEntries, {
        isConnected,
        selectedProvider: formState.provider || null,
      }),
      connectionUsage,
    );
    if (!serverId) return providers;
    return filterHiddenModelRows(providers, (provider, modelId) =>
      isModelHidden(hiddenModelsByScope, serverId, provider, modelId),
    );
  }, [
    connectionUsage,
    hiddenModelsByScope,
    snapshotEntries,
    isConnected,
    serverId,
    formState.provider,
  ]);
  const snapshotSelectedEntry = useMemo(
    () => selectSnapshotEntry(snapshotEntries, formState.provider),
    [formState.provider, snapshotEntries],
  );
  const snapshotSelectedProviderModels = filterSelectableModels(
    snapshotSelectedEntry?.models ?? null,
  );
  const selectedProviderIsLoading = snapshotSelectedEntry?.status === "loading";
  const snapshotSelectedProviderModes = resolveSelectedProviderModes({
    selectedEntry: snapshotSelectedEntry,
    provider: formState.provider,
    providerDefinitionMap: snapshotProviderDefinitionMap,
  });
  const providerDefinitions = snapshotProviderDefinitions;
  const providerDefinitionMap = snapshotProviderDefinitionMap;
  const selectableProviderDefinitionMap = snapshotSelectableProviderDefinitionMap;
  const allProviderModels = snapshotAllProviderModels;
  catalogRef.current = {
    selectableProviders: selectableProviderDefinitionMap,
    models: allProviderModels,
    providerPreferences: (provider) =>
      preferenceOverlayRef.current.current().providerPreferences?.[provider],
  };
  const modelSelectorProviders = snapshotModelSelectorProviders;
  const availableModels = snapshotSelectedProviderModels;
  const modeOptions = snapshotSelectedProviderModes;
  const selectedProviderHasError =
    snapshotSelectedEntry?.status === "error" || snapshotSelectedEntry?.status === "unavailable";
  const isModelSelectionLoading = resolveModelSelectionLoading({
    isConnected,
    selectedProviderHasError,
    resolutionStatus: resolution.status,
    snapshotIsLoading,
    selectedProviderIsLoading,
  });
  const isAllModelsLoading = isModelSelectionLoading;

  useEffect(() => {
    dispatch({
      type: "INPUTS_CHANGED",
      serverId,
      isVisible,
      isCreateFlow,
      isPreferencesLoading,
      hasSnapshot: snapshotEntries !== undefined,
      initialValues,
      preferences,
      providerModelsByProvider: snapshotProviderModelsByProvider,
      allowedProviderMap: snapshotResolvableProviderDefinitionMap,
      automaticSelection: {
        enabled: autoKeyFailover,
        order: keyOrder,
        selection: keySelection,
        entries: allProviderEntries,
      },
    });
  }, [
    serverId,
    isVisible,
    isCreateFlow,
    isPreferencesLoading,
    snapshotEntries,
    initialValues,
    preferences,
    snapshotProviderModelsByProvider,
    snapshotResolvableProviderDefinitionMap,
    autoKeyFailover,
    keyOrder,
    keySelection,
    allProviderEntries,
    dispatch,
  ]);

  const setProviderAndModelFromUser = useCallback(
    (provider: AgentProvider, modelId: string): boolean => {
      if (!formStore.setProviderAndModel(provider, modelId)) return false;
      const providerModels = allProviderModels.get(provider) ?? null;
      const nextModelId =
        normalizeSelectedModelId(modelId) || resolveDefaultModelId(providerModels);
      void updateCurrentPreferences((current) =>
        mergeSelectedComposerPreferences({
          preferences: current,
          provider,
          updates: {
            model: nextModelId || undefined,
          },
        }),
      ).catch(reportPreferenceSaveFailure);
      return true;
    },
    [allProviderModels, formStore, updateCurrentPreferences],
  );

  const clearProviderSelectionFromUser = useCallback(() => {
    dispatch({ type: "CLEAR_PROVIDER_SELECTION_FROM_USER" });
  }, [dispatch]);

  const applyProfileFromUser = useCallback(
    (
      profile: MaterializedAgentProfile,
      profileOptions?: { persistPreferences?: boolean; requireExactModel?: boolean },
    ) => {
      const provider = profile.provider as AgentProvider;
      if (!selectableProviderDefinitionMap.has(provider)) {
        return false;
      }

      const formBefore = formStore.getState();
      const previousProvider = formBefore.form.provider;
      const providerDef = selectableProviderDefinitionMap.get(provider);
      const providerModels = profileOptions?.requireExactModel
        ? (snapshotProviderModelsByProvider.get(provider) ?? null)
        : (allProviderModels.get(provider) ?? null);
      // Saved draft intent must not initialize successfully as an unrelated
      // catalog default. Providers without discovery retain the exact ID for
      // host validation; ordinary profile picking keeps its existing policy.
      if (
        profileOptions?.requireExactModel &&
        profile.modelId.trim() &&
        // COMPAT(default-model-id): added in v0.7.2, remove after 2026-12-06.
        // Legacy "default" names the provider default, not a concrete model.
        profile.modelId.trim() !== "default" &&
        providerModels !== null &&
        !findModelByReference(providerModels, profile.modelId)
      )
        return false;
      const providerPrefs = preferenceOverlayRef.current.current().providerPreferences?.[provider];
      const action = {
        type: "APPLY_PROFILE_FROM_USER" as const,
        provider,
        modelId: profile.modelId,
        modeId: profile.modeId,
        thinkingOptionId: profile.thinkingOptionId,
        systemPrompt: profile.systemPrompt,
        providerDef,
        providerModels,
        providerPrefs,
      };
      const nextState = resolveAgentForm(formBefore, action);
      const previousProviderModeIds = previousProvider
        ? (providerDefinitionMap.get(previousProvider)?.modes.map((mode) => mode.id) ?? [])
        : [];

      dispatch(action);
      // A saved per-draft intent initializes this composer only. Ordinary picker
      // actions retain their existing explicit preference-save behavior.
      if (profileOptions?.persistPreferences === false) return true;
      void updateCurrentPreferences((current) => {
        const { model, modeId, thinkingOptionId } = nextState.form;
        return applyAgentProfilePreferences({
          preferences: current,
          previousProvider,
          previousProviderModeIds,
          provider,
          modelId: model,
          modeId,
          thinkingOptionId,
          options: profile.options,
        });
      }).catch((error) => {
        console.warn("[useAgentFormState] persist profile preference failed", error);
      });
      return true;
    },
    [
      allProviderModels,
      dispatch,
      formStore,
      providerDefinitionMap,
      selectableProviderDefinitionMap,
      snapshotProviderModelsByProvider,
      updateCurrentPreferences,
    ],
  );

  const setModeFromUser = useCallback(
    (modeId: string) => {
      dispatch({ type: "SET_MODE_FROM_USER", modeId });
      const { provider } = formStore.getState().form;
      if (provider) {
        void updateCurrentPreferences((current) =>
          mergeSelectedComposerPreferences({
            preferences: current,
            provider,
            updates: {
              mode: modeId || undefined,
            },
          }),
        ).catch(reportPreferenceSaveFailure);
      }
    },
    [dispatch, formStore, updateCurrentPreferences],
  );

  const setModelFromUser = useCallback(
    (modelId: string) => {
      formStore.setModel(modelId);
      const { provider } = formStore.getState().form;
      if (provider) {
        const listed = allProviderModels.get(provider);
        const nextModelId =
          normalizeSelectedModelId(modelId) ||
          resolveDefaultModelId(listed?.length ? listed : null);
        void updateCurrentPreferences((current) =>
          mergeSelectedComposerPreferences({
            preferences: current,
            provider,
            updates: {
              model: nextModelId || undefined,
            },
          }),
        ).catch(reportPreferenceSaveFailure);
      }
    },
    [allProviderModels, formStore, updateCurrentPreferences],
  );

  const setThinkingOptionFromUser = useCallback(
    (thinkingOptionId: string, retainedOptions?: ProviderOptions) => {
      dispatch({ type: "SET_THINKING_OPTION_FROM_USER", thinkingOptionId });
      const { provider, model: modelId } = formStore.getState().form;
      if (provider && modelId) {
        void updateCurrentPreferences((current) =>
          mergeSelectedComposerPreferences({
            preferences: current,
            provider,
            updates: {
              thinkingByModel: {
                [modelId]: thinkingOptionId,
              },
              options: retainedOptions,
            },
          }),
        ).catch(reportPreferenceSaveFailure);
      }
    },
    [dispatch, formStore, updateCurrentPreferences],
  );

  const getSelectedProvider = useCallback(() => formStore.getState().form.provider, [formStore]);

  const refreshProviderModels = useCallback(
    (provider?: AgentProvider) => {
      void refreshSnapshot(provider ? [provider] : undefined);
    },
    [refreshSnapshot],
  );

  const refetchProviderModelsIfStale = useCallback(() => {
    refetchSnapshotIfStale(formState.provider);
  }, [formState.provider, refetchSnapshotIfStale]);

  const persistFormPreferences = useCallback(async () => {
    if (!formState.provider) {
      return;
    }
    await persistProviderPreferences({
      provider: formState.provider,
      formState,
      availableModels,
      updatePreferences: updateCurrentPreferences,
    });
  }, [availableModels, formState, updateCurrentPreferences]);

  const agentDefinition = formState.provider
    ? providerDefinitionMap.get(formState.provider)
    : undefined;
  const effectiveModel = resolveEffectiveModel(availableModels, formState.model);
  useSavedModelRemapNotice({
    isCreateFlow,
    isPreferencesLoading,
    provider: formState.provider,
    savedModel: initialValues?.model,
    preferences,
    availableModels,
  });
  const availableThinkingOptionsRaw = effectiveModel?.thinkingOptions;
  const availableThinkingOptions = useMemo(
    () => availableThinkingOptionsRaw ?? [],
    [availableThinkingOptionsRaw],
  );
  const isModelLoading = isModelSelectionLoading;
  const modelError = snapshotError;

  const workingDirIsEmpty = !workingDir.trim();

  return useMemo(
    () => ({
      selectedServerId: serverId,
      autoKeyFailover,
      setAutoKeyFailoverFromUser,
      keyOrder,
      setKeyOrderFromUser: keyOrderSupported ? setKeyOrderFromUser : undefined,
      keySelection,
      setKeySelectionFromUser: keySelectionSupported ? setKeySelectionFromUser : undefined,
      selectedProvider: formState.provider,
      getSelectedProvider,
      selectedMode: formState.modeId,
      setModeFromUser,
      selectedModel: formState.model,
      setModelFromUser,
      selectedThinkingOptionId: formState.thinkingOptionId,
      setThinkingOptionFromUser,
      selectedSystemPrompt: formState.systemPrompt,
      workingDir,
      providerDefinitions,
      providerDefinitionMap,
      agentDefinition,
      allProviderEntries,
      modeOptions,
      availableModels: availableModels ?? [],
      allProviderModels,
      modelSelectorProviders,
      isAllModelsLoading,
      isProviderModelsRefreshing: snapshotIsRefreshing,
      availableThinkingOptions,
      isModelLoading,
      modelError,
      refreshProviderModels,
      refetchProviderModelsIfStale,
      setProviderAndModelFromUser,
      applyProfileFromUser,
      clearProviderSelectionFromUser,
      workingDirIsEmpty,
      persistFormPreferences,
    }),
    [
      serverId,
      autoKeyFailover,
      setAutoKeyFailoverFromUser,
      keyOrder,
      keyOrderSupported,
      keySelection,
      keySelectionSupported,
      setKeySelectionFromUser,
      setKeyOrderFromUser,
      getSelectedProvider,
      formState.provider,
      formState.modeId,
      formState.model,
      formState.thinkingOptionId,
      formState.systemPrompt,
      workingDir,
      setModeFromUser,
      setModelFromUser,
      setThinkingOptionFromUser,
      providerDefinitions,
      providerDefinitionMap,
      agentDefinition,
      allProviderEntries,
      modeOptions,
      availableModels,
      allProviderModels,
      modelSelectorProviders,
      isAllModelsLoading,
      snapshotIsRefreshing,
      availableThinkingOptions,
      isModelLoading,
      modelError,
      refreshProviderModels,
      refetchProviderModelsIfStale,
      setProviderAndModelFromUser,
      applyProfileFromUser,
      clearProviderSelectionFromUser,
      workingDirIsEmpty,
      persistFormPreferences,
    ],
  );
}

export type CreateAgentInitialValues = FormInitialValues;
