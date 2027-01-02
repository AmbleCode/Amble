// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { useToast } from "@/contexts/toast-api-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import {
  buildAcpProviderConfigPatch,
  getAcpProviderCatalog,
  type AcpProviderCatalogItem,
} from "@/hooks/use-acp-provider-catalog";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { selectHostFeature, useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  createCustomCommandId,
  createInstanceId,
  newCustomCommandConfig,
  newInstanceConfig,
  readRemovalCopy,
} from "./instance";
import type { AddInstance } from "./instance-form-model";
import { readHeldProviderIds } from "./held-provider-ids";
import { createProviderSettingsWriter, type ProviderSettingsWriter } from "./instance-settings";

export type ProviderEntry = NonNullable<ReturnType<typeof useProvidersSnapshot>["entries"]>[number];

export interface ProviderConfigActions {
  /** The provider whose Enabled switch is being saved. */
  togglingProviderId: string | null;
  setEnabled: (providerId: string, enabled: boolean) => void;
  /** Config owns the provider, so Remove can delete it. */
  canRemove: (entry: ProviderEntry) => boolean;
  /**
   * The provider being removed, as it was when the user confirmed. It stays set once the removal
   * succeeds, because whatever shows the provider closes next and keeps showing it until then, and
   * ends when the host lists the provider again, as when the user adds it back.
   */
  removing: ProviderEntry | null;
  /** Asks first; resolves true once the provider is gone from config. */
  remove: (entry: ProviderEntry, providerLabel: string) => Promise<boolean>;
  /** A provider is being added. Until it lands, every other addition is refused. */
  creating: boolean;
  /** The catalog provider being added. */
  addingProviderId: string | null;
  /**
   * Writes a catalog provider to config and probes it; resolves true once it is listed. A provider
   * the host already holds under that ID is left as it is.
   */
  addFromCatalog: (entry: AcpProviderCatalogItem) => Promise<boolean>;
  /** Adds another instance of a registered provider under an ID no provider holds. */
  addInstance: AddInstance;
  /** Adds an ACP agent started by a command the user typed; resolves its ID, or null. */
  addCustomCommand: (name: string, command: string[]) => Promise<string | null>;
}

/** Writes a provider's Enabled flag, adds catalog providers and removes config-owned ones. */
export function useProviderConfigActions(serverId: string): ProviderConfigActions {
  const { t } = useTranslation();
  const toast = useToast();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const { entries, refresh } = useProvidersSnapshot(serverId);
  const supportsProviderRemoval = useHostFeature(serverId, "providerRemoval");
  const [togglingProviderId, setTogglingProviderId] = useState<string | null>(null);
  const [removal, setRemoval] = useState<{ entry: ProviderEntry; done: boolean } | null>(null);
  const removingRef = useRef<string | null>(null);
  const client = useHostRuntimeClient(serverId);
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState<{ catalogId: string | null } | null>(null);
  const addingRef = useRef(false);

  const setEnabled = useCallback(
    (providerId: string, enabled: boolean) => {
      setTogglingProviderId(providerId);
      void patchConfig({ providers: { [providerId]: { enabled } } })
        .catch((error: unknown) => {
          Alert.alert(
            t("settings.providers.updateErrorTitle"),
            error instanceof Error ? error.message : String(error),
          );
        })
        .finally(() => {
          setTogglingProviderId((current) => (current === providerId ? null : current));
        });
    },
    [patchConfig, t],
  );

  // Config owns derived providers and the opt-in bundled catalog providers.
  const canRemove = useCallback(
    (entry: ProviderEntry) => {
      const providerConfig = config?.providers?.[entry.provider];
      if (!supportsProviderRemoval || entry.source !== "custom" || !providerConfig) return false;
      return Boolean(
        providerConfig.extends ||
        getAcpProviderCatalog().some(
          (catalogEntry) => catalogEntry.id === entry.provider && catalogEntry.bundledProvider,
        ),
      );
    },
    [config, supportsProviderRemoval],
  );

  const remove = useCallback(
    async (entry: ProviderEntry, providerLabel: string) => {
      if (removingRef.current) return false;
      removingRef.current = entry.provider;
      try {
        const copy = readRemovalCopy(entry, config?.providers?.[entry.provider]);
        const confirmed = await confirmDialog({
          title: t("settings.providers.remove.confirmTitle", { name: providerLabel }),
          message: t(copy.message),
          confirmLabel: t("settings.providers.remove.confirm"),
          destructive: true,
        });
        if (!confirmed) return false;
        setRemoval({ entry, done: false });
        await patchConfig({ removeProviders: [entry.provider] });
        setRemoval({ entry, done: true });
        return true;
      } catch (error) {
        setRemoval(null);
        Alert.alert(
          t("settings.providers.remove.errorTitle"),
          error instanceof Error ? error.message : String(error),
        );
        return false;
      } finally {
        removingRef.current = null;
      }
    },
    [config, patchConfig, t],
  );

  // A sheet outlives each opening, so a finished removal ends here rather than with the sheet.
  if (removal?.done && entries?.some((entry) => entry.provider === removal.entry.provider)) {
    setRemoval(null);
  }

  // One addition at a time, from before its ID is chosen until it is listed.
  const add = useCallback(
    async (catalogId: string | null, write: () => Promise<string>) => {
      if (addingRef.current) return null;
      addingRef.current = true;
      setAdding({ catalogId });
      try {
        const providerId = await write();
        await refresh([providerId]);
        return providerId;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
        return null;
      } finally {
        addingRef.current = false;
        setAdding(null);
      }
    },
    [refresh, toast],
  );

  const readHeld = useCallback(async () => {
    if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
    return readHeldProviderIds({ client, queryClient, serverId });
  }, [client, queryClient, serverId, t]);

  const addFromCatalog = useCallback(
    async (entry: AcpProviderCatalogItem) => {
      const added = await add(entry.id, async () => {
        const held = await readHeld();
        // Another device may have added it since the list was drawn; its entry stays.
        if (!held.has(entry.id)) {
          await patchConfig(
            buildAcpProviderConfigPatch(entry, (feature) =>
              selectHostFeature(useSessionStore.getState(), serverId, feature),
            ),
          );
        }
        return entry.id;
      });
      return added !== null;
    },
    [add, patchConfig, readHeld, serverId],
  );

  const addInstance = useCallback<AddInstance>(
    (instance) =>
      add(null, async () => {
        const providerId = createInstanceId(instance.baseId, instance.name, await readHeld());
        await patchConfig({ providers: { [providerId]: newInstanceConfig(instance) } });
        return providerId;
      }),
    [add, patchConfig, readHeld],
  );

  const addCustomCommand = useCallback(
    (name: string, command: string[]) =>
      add(null, async () => {
        const providerId = createCustomCommandId(
          name,
          [...(await readHeld())],
          getAcpProviderCatalog().map((entry) => entry.id),
        );
        await patchConfig({
          providers: { [providerId]: newCustomCommandConfig(name, command) },
        });
        return providerId;
      }),
    [add, patchConfig, readHeld],
  );

  return {
    togglingProviderId,
    setEnabled,
    canRemove,
    removing: removal?.entry ?? null,
    remove,
    creating: adding !== null,
    addingProviderId: adding?.catalogId ?? null,
    addFromCatalog,
    addInstance,
    addCustomCommand,
  };
}

/** Writes one instance's declared settings: values to config, secrets to the host's secret store. */
export function useProviderSettingsWriter(
  serverId: string,
  providerId: string,
): ProviderSettingsWriter {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const client = useHostRuntimeClient(serverId);
  return useMemo(
    () =>
      createProviderSettingsWriter({
        serverId,
        providerId,
        queryClient,
        client,
        unavailableMessage: t("workspace.terminal.hostDisconnected"),
      }),
    [client, providerId, queryClient, serverId, t],
  );
}
