import React, { useMemo } from "react";
import { Platform, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { resolveAppVersion } from "@/utils/app-version";
import { settingsStyles } from "@/styles/settings";
import { RegistryLink } from "./details";
import { CuratedExtensionCard } from "./curated-card";
import { teamsReleaseAvailability, TEAMS_RELEASE } from "./teams-compatibility";
import { builtExtensions } from "./built-catalog";
import { INSTALLED_NOTE, installedStatusText } from "./built-extension";
import { isInstalledStatus, type InstalledStatus } from "./installed-state";
import { ManagePluginsButton } from "./manage-plugins";

const source = builtExtensions.find((entry) => entry.id === "amble-teams")!;

/** Header line of the Teams detail: the published preview and what it needs. */
export function useTeamsSubtitle(): string {
  const { t } = useTranslation();
  return t("Preview {{version}} · Requires Amble 0.1.6 and Teams host support", {
    version: TEAMS_RELEASE.version,
  });
}

/**
 * Next action for Teams while no verified release is listed: the published preview's
 * download, with availability judged against the selected host's reported support.
 */
export function TeamsActionPanel({
  serverId,
  installed = { kind: "unknown" },
}: {
  serverId?: string;
  installed?: InstalledStatus;
}) {
  const { t } = useTranslation();
  const info = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.serverInfo : undefined,
  );
  const availability =
    Platform.OS === "ios" || Platform.OS === "android"
      ? "Use Amble desktop or a browser to run downloaded plugins."
      : teamsReleaseAvailability({
          clientVersion: resolveAppVersion(),
          hostVersion: info?.version ?? null,
          hostCapability: info?.features?.ambleTeams === true,
          owner: info?.permissions?.includes("daemon.manage") === true,
        });
  const isInstalled = isInstalledStatus(installed);
  const status = useMemo(
    () => (
      <Text style={settingsStyles.rowTitle}>
        {t(installedStatusText(installed) ?? availability)}
      </Text>
    ),
    [availability, installed, t],
  );
  const actions = useMemo(
    () => (
      <>
        {isInstalled ? <ManagePluginsButton serverId={serverId} name={t("Amble Teams")} /> : null}
        <RegistryLink
          label={t("Download extension")}
          url={TEAMS_RELEASE.download}
          variant={isInstalled ? "outline" : "default"}
        />
        <RegistryLink
          label={t("Installation instructions")}
          url="https://github.com/AmbleCode/amble-teams#installation"
        />
      </>
    ),
    [isInstalled, serverId, t],
  );
  return (
    <CuratedExtensionCard
      identity={false}
      name={t("Amble Teams")}
      subtitle=""
      description=""
      status={status}
      actions={actions}
      note={
        isInstalled
          ? t(INSTALLED_NOTE)
          : `${t("Install the extracted folder through Plugins on the selected computer. Downloading does not install or enable trusted code.")} ${t(source.reason)}`
      }
    />
  );
}
