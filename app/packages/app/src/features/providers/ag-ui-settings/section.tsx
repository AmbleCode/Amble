import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { agUiSettingsResources } from "@/i18n/resources/ag-ui-settings";
import { AgUiProvidersPanel } from "./panel";
import { useAgUiProviders, type AgUiProvidersClient } from "./use-ag-ui-providers";

function Connected({ client }: { client: AgUiProvidersClient }) {
  const { t } = useTranslation();
  const model = useAgUiProviders(client);
  return (
    <SettingsSection
      title={t("agUiSettings.title", { defaultValue: agUiSettingsResources.en.title })}
      testID="ag-ui-section"
    >
      <AgUiProvidersPanel model={model} />
    </SettingsSection>
  );
}

/**
 * Settings > Amble Tools. Owner only, and only on a host that advertises the
 * capability (COMPAT agUiProviders, ADR-0183): otherwise it renders nothing, and an older host is
 * never asked.
 */
export function AgUiProvidersSection({ serverId }: { serverId: string }) {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.agUiProviders === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId);
  if (!supported || !isOwner || !client) return null;
  return <Connected key={serverId} client={client} />;
}
