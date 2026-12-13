import { useCallback, useMemo, useRef, useState } from "react";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type {
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import { useRoutingHealth, type AmbleRoutingDaemonClient } from "@/features/routing/amble-routing";
import type { UseAgentFormStateResult } from "@/hooks/use-agent-form-state";
import {
  mergeProviderPreferences,
  useFormPreferences,
  type ProviderPreferences,
} from "@/hooks/use-form-preferences";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { resolveProviderDefinition } from "@/utils/provider-definitions";

export interface RoutedDraftSettings {
  /** The connection the chat would start on. */
  provider: string;
  modelId: string;
  providerDefinitions: AgentProviderDefinition[];
  modeOptions: AgentMode[];
  selectedMode: string;
  setMode: (modeId: string) => void;
  thinkingOptions: NonNullable<AgentModelDefinition["thinkingOptions"]>;
  selectedThinkingOptionId: string;
  setThinkingOption: (thinkingOptionId: string) => void;
}

function findEntryModel(
  models: AgentModelDefinition[] | undefined,
  modelId: string | null,
): AgentModelDefinition | undefined {
  if (!models) return undefined;
  return (
    models.find((model) => model.id === modelId) ??
    models.find((model) => model.isDefault) ??
    models[0]
  );
}

function firstListed(
  options: readonly { id: string }[],
  ...candidates: (string | undefined)[]
): string {
  const listed = candidates.find((id) => options.some((option) => option.id === id));
  return listed ?? options[0]?.id ?? "";
}

/** A choice made here, else the entry's starting mode, else what this connection used last. */
function selectRoutedChoices(input: {
  entryDefaultMode: string | undefined;
  providerDefaultMode: string | undefined;
  model: AgentModelDefinition | undefined;
  modeOptions: AgentMode[];
  stored: ProviderPreferences | undefined;
  local: { mode?: string; thinking?: string } | undefined;
}) {
  const { model, stored, local } = input;
  return {
    selectedMode: firstListed(
      input.modeOptions,
      local?.mode,
      input.entryDefaultMode,
      stored?.mode,
      input.providerDefaultMode,
    ),
    selectedThinkingOptionId: firstListed(
      model?.thinkingOptions ?? [],
      local?.thinking,
      stored?.thinkingByModel?.[model?.id ?? ""],
      model?.defaultThinkingOptionId,
    ),
  };
}

/**
 * The thinking and permission controls of a new chat under Amble Routing. They are the next
 * entry's own, remembered under that connection the same way as when it is picked by hand.
 * Null for any other provider, and for a host that would drop the choices.
 */
export function useRoutedDraftSettings(input: {
  serverId: string | null;
  selectedProvider: string | null;
  cwd: string;
}): RoutedDraftSettings | null {
  const { serverId, selectedProvider, cwd } = input;
  const supported = useHostFeature(serverId, "ambleRoutingChatSettings");
  const active = supported && selectedProvider === LYRE_ROUTING_PROVIDER_ID;
  const daemon = useHostRuntimeClient(serverId ?? "") as unknown as AmbleRoutingDaemonClient | null;
  const { providerId, modelId: entryModelId, entries, status } = useRoutingHealth(daemon, active);
  const { entries: snapshot } = useProvidersSnapshot(serverId, { cwd });
  const { preferences, updatePreferences } = useFormPreferences();
  // Choices made here, per connection, ahead of the stored preferences catching up.
  const [chosen, setChosen] = useState<Record<string, { mode?: string; thinking?: string }>>({});

  const entry = active ? snapshot?.find((candidate) => candidate.provider === providerId) : null;
  const provider = entry?.provider ?? null;
  const model = findEntryModel(entry?.models, entryModelId);
  const modelId = model?.id ?? entryModelId ?? "";

  const modeOptions = useMemo<AgentMode[]>(() => entry?.modes ?? [], [entry?.modes]);
  const thinkingOptions = useMemo(() => model?.thinkingOptions ?? [], [model?.thinkingOptions]);
  const entryDefaultMode = entries?.find(
    (candidate) => status.kind === "running" && candidate.id === status.entryId,
  )?.defaultModeId;
  const { selectedMode, selectedThinkingOptionId } = selectRoutedChoices({
    entryDefaultMode,
    providerDefaultMode: entry?.defaultModeId ?? undefined,
    model,
    modeOptions,
    stored: preferences.providerPreferences?.[provider ?? ""],
    local: chosen[provider ?? ""],
  });

  const remember = useCallback(
    (choice: { mode?: string; thinking?: string }) => {
      if (!provider) return;
      setChosen((current) => ({ ...current, [provider]: { ...current[provider], ...choice } }));
      void updatePreferences((current) =>
        mergeProviderPreferences({
          preferences: current,
          provider,
          updates: {
            ...(choice.mode ? { mode: choice.mode } : {}),
            ...(choice.thinking && modelId
              ? { thinkingByModel: { [modelId]: choice.thinking } }
              : {}),
          },
        }),
      ).catch((error) => {
        console.warn("[useRoutedDraftSettings] persist preference failed", error);
      });
    },
    [modelId, provider, updatePreferences],
  );
  const setMode = useCallback((mode: string) => remember({ mode }), [remember]);
  const setThinkingOption = useCallback((thinking: string) => remember({ thinking }), [remember]);
  const providerDefinitions = useMemo(() => {
    const definition = provider ? resolveProviderDefinition(provider, snapshot) : undefined;
    return definition ? [definition] : [];
  }, [provider, snapshot]);

  return useMemo(
    () =>
      provider
        ? {
            provider,
            modelId,
            providerDefinitions,
            modeOptions,
            selectedMode,
            setMode,
            thinkingOptions,
            selectedThinkingOptionId,
            setThinkingOption,
          }
        : null,
    [
      modeOptions,
      modelId,
      provider,
      providerDefinitions,
      selectedMode,
      selectedThinkingOptionId,
      setMode,
      setThinkingOption,
      thinkingOptions,
    ],
  );
}

/** The draft form with the routed connection's controls in place of Amble Routing's empty ones. */
export function withRoutedSettings<Form extends UseAgentFormStateResult>(
  form: Form,
  routed: RoutedDraftSettings | null,
): Form & { modeProvider?: string } {
  if (!routed) return form;
  return {
    ...form,
    modeProvider: routed.provider,
    providerDefinitions: routed.providerDefinitions,
    modeOptions: routed.modeOptions,
    selectedMode: routed.selectedMode,
    setModeFromUser: routed.setMode,
    availableThinkingOptions: routed.thinkingOptions,
    selectedThinkingOptionId: routed.selectedThinkingOptionId,
    setThinkingOptionFromUser: routed.setThinkingOption,
  };
}

/** What the draft's controls run on: the form's own selection, or the routed connection's. */
export function resolveDraftControlsTarget(
  routed: RoutedDraftSettings | null,
  own: {
    provider: AgentProvider | null;
    modeId: string;
    modelId: string;
    thinkingOptionId: string;
  },
) {
  if (!routed) return { ...own, createModeId: null, createThinkingOptionId: null };
  return {
    provider: routed.provider,
    modeId: routed.selectedMode,
    modelId: routed.modelId,
    thinkingOptionId: routed.selectedThinkingOptionId,
    createModeId: routed.selectedMode,
    createThinkingOptionId: routed.selectedThinkingOptionId,
  };
}

/** `getSelectedProvider` for the options model, which must see the routed connection. */
export function useRoutedProviderGetter(
  routed: RoutedDraftSettings | null,
  getFormProvider: () => AgentProvider | null,
): () => AgentProvider | null {
  const routedRef = useRef<string | null>(null);
  routedRef.current = routed?.provider ?? null;
  return useCallback(() => routedRef.current ?? getFormProvider(), [getFormProvider]);
}
