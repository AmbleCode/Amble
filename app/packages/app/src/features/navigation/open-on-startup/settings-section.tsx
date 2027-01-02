import { useCallback, useEffect, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { getIsElectron } from "@/constants/platform";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useFetchQuery } from "@/data/query";

type StartupState =
  | { available: false; reason: "development" | "unsupported-platform" }
  | {
      available: true;
      enabled: boolean;
      status: "enabled" | "disabled" | "requires-approval" | "blocked";
    };
const queryKey = ["desktop-open-on-startup"] as const;
const readStartup = () => invokeDesktopCommand<StartupState>("get_open_on_startup");
const saveStartup = (enabled: boolean) =>
  invokeDesktopCommand<StartupState>("set_open_on_startup", { enabled });

function hintKey(state: StartupState | undefined, loading: boolean, saving: boolean) {
  if (saving) return "settings.hostSections.startup.saving";
  if (loading) return "settings.hostSections.startup.loading";
  if (state?.available === false) return "settings.hostSections.startup.development";
  if (state?.status === "requires-approval") return "settings.hostSections.startup.approval";
  if (state?.status === "blocked") return "settings.hostSections.startup.blocked";
  return "settings.hostSections.startup.hint";
}

export function OpenOnStartupSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows: (rows: ReactNode) => ReactNode;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  return isLocal && getIsElectron() ? (
    <LocalStartupSetting renderRows={renderRows} />
  ) : (
    renderRows(null)
  );
}

function LocalStartupSetting({ renderRows }: { renderRows: (rows: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = useFetchQuery({
    queryKey,
    queryFn: readStartup,
    retry: false,
    staleTimeMs: 0,
    dataShape: "value",
  });
  const mutation = useMutation({
    mutationFn: saveStartup,
    onSuccess: (state) => client.setQueryData(queryKey, state),
    // A native write may have succeeded before readback failed. Refresh without retrying the write.
    onError: () => void query.refetch(),
  });
  // The OS pages that change this setting are other windows: Amble is never hidden, so the query
  // library sees no focus change. Window focus is the signal to read the setting again.
  const { refetch } = query;
  useEffect(() => {
    const read = () => void refetch();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [refetch]);
  // A background re-read keeps the switch usable, so the click that focuses Amble is not lost.
  const pending = query.isPending || mutation.isPending;
  const change = useCallback(
    (enabled: boolean) => {
      if (!pending && query.data?.available) mutation.mutate(enabled);
    },
    [pending, query.data, mutation],
  );
  const retry = useCallback(() => {
    mutation.reset();
    void query.refetch();
  }, [mutation, query]);
  if (query.data?.available === false && query.data.reason === "unsupported-platform") {
    return renderRows(null);
  }
  const failed = query.isError || mutation.isError;
  return renderRows(
    <SettingsRow
      label={t("settings.hostSections.startup.label")}
      hint={t(hintKey(query.data, query.isPending, mutation.isPending))}
      error={
        failed
          ? t(
              mutation.isError
                ? "settings.hostSections.startup.saveFailed"
                : "settings.hostSections.startup.loadFailed",
            )
          : undefined
      }
      testID="open-on-startup-setting"
    >
      {query.isError ? (
        <Button variant="outline" size="sm" onPress={retry} disabled={query.isFetching}>
          {t("settings.hostSections.startup.retry")}
        </Button>
      ) : (
        <Switch
          value={query.data?.available === true && query.data.enabled}
          onValueChange={change}
          disabled={pending || !query.data?.available}
          accessibilityLabel={t("settings.hostSections.startup.label")}
          testID="open-on-startup-toggle"
        />
      )}
    </SettingsRow>,
  );
}
