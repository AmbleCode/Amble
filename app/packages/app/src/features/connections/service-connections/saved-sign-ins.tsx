import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { settingsSheetNote } from "./sheet-note";

function savedSignInsQueryKey(serverId: string) {
  return ["site-logins", serverId] as const;
}

interface SavedSignInRowProps {
  login: { origin: string; username: string; hasTotp?: boolean };
  onForget: (origin: string) => Promise<void>;
}

function SavedSignInRow({ login, onForget }: SavedSignInRowProps) {
  const { t } = useTranslation();
  const host = new URL(login.origin).host;
  const handlePress = useCallback(() => void onForget(login.origin), [login.origin, onForget]);
  const hint = login.hasTotp
    ? `${login.username} · ${t("siteLogin.saved.authenticator", { defaultValue: "Authenticator saved" })}`
    : login.username;
  return (
    <SettingsRow label={host} hint={hint} testID={`saved-sign-in-${host}`}>
      <Button
        variant="outline"
        accessibilityLabel={t("siteLogin.forget.title", {
          defaultValue: "Forget {{host}} sign-in?",
          host,
        })}
        onPress={handlePress}
      >
        {t("siteLogin.forget.confirm", { defaultValue: "Forget" })}
      </Button>
    </SettingsRow>
  );
}

/** The computer's saved sign-ins: site and username only. Shared with the Connected list. */
export function useSiteLogins(serverId: string) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "siteLogins");
  const query = useFetchQuery({
    queryKey: savedSignInsQueryKey(serverId),
    enabled: Boolean(visible && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 10_000,
    queryFn: async () => {
      if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
      return (await client.listSiteLogins()).logins;
    },
  });
  return { client, supported, query };
}

/**
 * Sign-ins the person chose to remember when an agent asked them to sign in to a site.
 * Passwords never leave the host; this list shows the site and username only.
 */
export function SavedSignIns({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { client, supported, query } = useSiteLogins(serverId);
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);

  const forget = useCallback(
    async (origin: string) => {
      if (!client) return;
      const host = new URL(origin).host;
      const confirmed = await confirmDialog({
        title: t("siteLogin.forget.title", { defaultValue: "Forget {{host}} sign-in?", host }),
        message: t("siteLogin.forget.message", {
          defaultValue: "Agents will ask you to sign in again the next time they need this site.",
        }),
        confirmLabel: t("siteLogin.forget.confirm", { defaultValue: "Forget" }),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
      setFailed(false);
      try {
        const result = await client.forgetSiteLogin({ origin });
        queryClient.setQueryData(savedSignInsQueryKey(serverId), result.logins);
      } catch {
        setFailed(true);
      }
    },
    [client, queryClient, serverId, t],
  );

  const logins = query.data ?? [];
  if (!supported) return null;

  return (
    <View testID="saved-sign-ins">
      {logins.length === 0 ? (
        <Text style={settingsSheetNote.note}>
          {t(query.isError ? "connectionLists.couldNotCheck" : "connectionLists.nothingSaved")}
        </Text>
      ) : (
        <SettingsCard>
          {logins.map((login) => (
            <SavedSignInRow key={login.origin} login={login} onForget={forget} />
          ))}
        </SettingsCard>
      )}
      {failed ? (
        <Text accessibilityRole="alert" style={settingsSheetNote.note}>
          {t("siteLogin.forget.failed", {
            defaultValue: "Could not forget that sign-in. Try again.",
          })}
        </Text>
      ) : null}
    </View>
  );
}
