import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { OwnerOnlyAccess } from "@/components/settings/owner-only-access";
import type { Dot } from "../model";
import { styles } from "../styles";
import { sharingStatus, type BotsSharingHost, type BotsSharingPorts } from "./model";
import { useBotsSharingSettings } from "./settings-state";

type SharingState = ReturnType<typeof useBotsSharingSettings>;
// The Developer audience is retired (owner decision 2026-11-16). COMPAT(developerRole): a saved
// "developer" audience is read as Full Access only and rewritten on the next save; remove after
// 2027-05-16.
function AudienceFields(_props: { state: SharingState }) {
  return <OwnerOnlyAccess testID="song-sharing-owner-only" />;
}

export function BotsSpecialistSharing({
  dot,
  hosts,
  ports,
  active = true,
}: {
  dot: Dot;
  hosts: readonly BotsSharingHost[];
  ports: BotsSharingPorts;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const state = useBotsSharingSettings(dot, hosts, ports, active);
  const hostDisplay = useMemo(
    () => ({
      label:
        hosts.find((host) => host.serverId === state.serverId)?.label ?? t("Choose a computer"),
    }),
    [hosts, state.serverId, t],
  );
  const hostOptions = useMemo(
    () =>
      hosts
        .filter((host) => host.available)
        .map((host) => ({ id: host.serverId, value: host.serverId, label: host.label })),
    [hosts],
  );
  const cannotShare =
    state.busy ||
    state.pending ||
    !dot.name.trim() ||
    (state.audience === "developer" && !state.projectId);
  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t("Other connected users")}</Text>
      <Text style={styles.muted}>
        {t("Sharing with other connected users is separate from your account sharing.")}
      </Text>
      <SelectField
        label={t("Share on computer")}
        value={state.serverId}
        placeholder={t("Choose a computer")}
        selectedDisplay={hostDisplay}
        onChange={state.chooseHost}
        options={hostOptions}
        emptyText={t("No connected computers with specialist sharing support")}
      />
      {!!state.serverId && (
        <>
          {!state.available ? (
            <Text style={styles.muted}>
              {t("This computer is unavailable. Reconnect before changing sharing.")}
            </Text>
          ) : (
            <>
              <Text style={styles.muted}>
                {t(sharingStatus(state.busy, state.record?.shared === true, state.canManage))}
              </Text>
              {state.canManage && (
                <>
                  <AudienceFields state={state} />
                  <Button variant="outline" disabled={cannotShare} onPress={state.share}>
                    {state.record?.shared ? t("Update shared specialist") : t("Share specialist")}
                  </Button>
                  {state.record?.shared && (
                    <Button
                      variant="outline"
                      disabled={state.busy || state.pending}
                      onPress={state.stop}
                    >
                      {t("Stop sharing")}
                    </Button>
                  )}
                </>
              )}
              <Button variant="ghost" size="sm" disabled={state.busy} onPress={state.refresh}>
                {t("Refresh sharing")}
              </Button>
            </>
          )}
          {!!state.notice && (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {state.notice}
            </Text>
          )}
        </>
      )}
    </View>
  );
}
