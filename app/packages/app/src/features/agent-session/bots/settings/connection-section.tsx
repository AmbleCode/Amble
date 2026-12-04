import { Suspense, lazy, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsDetailRow, SettingsRow, SettingsSection } from "@/components/settings";
import { useAgUiProviders } from "@/features/providers/ag-ui-settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { Dot } from "../model";
import { PaneRows } from "./pane-rows";
import { connectionSummary } from "./summaries";

// Loaded only when a person opens the key editor, so the sheet's module graph stays out of every
// screen that never asks for a key.
const BotKeySheet = lazy(() => import("./key-sheet"));

/**
 * A connected Bot's address and key, as OpenBot's Setup > Connection and Key pages show them. The
 * endpoint's host is read-only here (it is set up in Settings > AI & agents); the key is write-only,
 * so the field always starts empty and saved keys are never drawn. Only the Owner of the computer
 * sees it, and only for a Bot that runs on an AG-UI endpoint.
 */
export function BotConnectionSection({ dot, serverId }: { dot: Dot; serverId: string | null }) {
  const providerId = dot.modelBinding?.provider;
  const supported = useSessionStore(
    (state) => state.sessions[serverId ?? ""]?.serverInfo?.features?.agUiProviders === true,
  );
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId ?? ""]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId ?? "");
  const agUi = providerId?.startsWith("ag-ui-") === true && supported && owner && client;
  return agUi && client ? <ConnectedConnection providerId={providerId!} client={client} /> : null;
}

function ConnectedConnection({
  providerId,
  client,
}: {
  providerId: string;
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
}) {
  const { t } = useTranslation();
  const model = useAgUiProviders(client);
  const provider = useMemo(
    () => model.providers.find((entry) => entry.id === providerId) ?? null,
    [model.providers, providerId],
  );
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const openKey = useCallback(() => setOpen(true), []);
  if (model.phase !== "ready" || !provider) return null;
  const saved = provider.hasCredential;
  return (
    <SettingsSection title={t("Connection")} testID="song-settings-connection">
      <PaneRows>
        <SettingsRow
          label={t("Endpoint")}
          hint={connectionSummary({ host: provider.host, hasKey: saved })}
          testID="song-settings-endpoint"
        />
        <SettingsDetailRow
          label={t("Key")}
          summary={saved ? t("A key is set") : t("No key is set")}
          onPress={openKey}
          testID="song-settings-key"
        />
      </PaneRows>
      {open ? (
        <Suspense fallback={null}>
          <BotKeySheet provider={provider} model={model} onClose={close} />
        </Suspense>
      ) : null}
    </SettingsSection>
  );
}
