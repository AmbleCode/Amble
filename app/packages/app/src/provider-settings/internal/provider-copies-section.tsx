// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsAddRow,
  SettingsCard,
  SettingsDetailRow,
  SettingsSection,
} from "@/components/settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useProviderSettingsStore } from "@/stores/provider-settings-store";
import { listProviderCopies } from "./instance";
import { InstanceSheet } from "./instance-sheet";
import type { ProviderEntry } from "./provider-config";
import { ProviderGlyph } from "./provider-glyph";

/**
 * The provider copies of one computer, listed beside its accounts and keys. A row opens the copy's
 * own detail. Hidden on hosts that cannot make copies.
 */
export function ProviderCopiesSection({
  serverId,
  listedAsAccounts,
}: {
  serverId: string;
  /** Copies already shown as rows in Accounts and keys, which is their one place. */
  listedAsAccounts?: readonly string[];
}) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId, "providerInstances");
  const connected = useHostRuntimeIsConnected(serverId);
  const { entries } = useProvidersSnapshot(serverId);
  const { config } = useDaemonConfig(serverId);
  const openProvider = useProviderSettingsStore((state) => state.open);
  const [adding, setAdding] = useState(false);
  const openAdd = useCallback(() => setAdding(true), []);
  const closeAdd = useCallback(() => setAdding(false), []);
  const open = useCallback(
    (provider: string) => openProvider({ serverId, provider }),
    [openProvider, serverId],
  );
  const handleCreated = useCallback(
    (provider: string) => {
      setAdding(false);
      open(provider);
    },
    [open],
  );
  const copies = useMemo(
    () =>
      config
        ? listProviderCopies(entries ?? [], config.providers).filter(
            (entry) => !listedAsAccounts?.includes(entry.provider),
          )
        : [],
    [config, entries, listedAsAccounts],
  );
  if (!supported || !connected || !config) return null;

  return (
    <SettingsSection
      title={t("settings.providers.instance.copiesTitle")}
      info={t("settings.providers.instance.duplicateHint")}
      testID="provider-copies-section"
    >
      <SettingsCard>
        {copies.map((entry) => (
          <CopyRow
            key={entry.provider}
            serverId={serverId}
            entry={entry}
            baseLabel={
              entries?.find((candidate) => candidate.provider === entry.extends)?.label ??
              entry.extends
            }
            onOpen={open}
          />
        ))}
        <SettingsAddRow
          label={t("settings.providers.instance.duplicateProvider")}
          onPress={openAdd}
          testID="provider-copies-add"
        />
      </SettingsCard>
      <InstanceSheet
        serverId={serverId}
        visible={adding}
        onClose={closeAdd}
        onCreated={handleCreated}
      />
    </SettingsSection>
  );
}

function CopyRow({
  serverId,
  entry,
  baseLabel,
  onOpen,
}: {
  serverId: string;
  entry: ProviderEntry;
  baseLabel: string | undefined;
  onOpen: (provider: string) => void;
}) {
  const handlePress = useCallback(() => onOpen(entry.provider), [entry.provider, onOpen]);
  const icon = useMemo(
    () => <ProviderGlyph serverId={serverId} provider={entry.provider} />,
    [entry.provider, serverId],
  );
  return (
    <SettingsDetailRow
      label={entry.label ?? entry.provider}
      leading={icon}
      hint={baseLabel}
      onPress={handlePress}
      testID={`provider-copy-${entry.provider}`}
    />
  );
}
