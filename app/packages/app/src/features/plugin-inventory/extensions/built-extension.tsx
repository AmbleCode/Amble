import React, { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { useAddonInstall, type AddonInstallState } from "./use-addon-install";
import { useAddonManage } from "./use-addon-manage";
import { CuratedExtensionCard } from "./curated-card";
import type { BuiltExtension } from "./built-catalog";
import { RegistryLink } from "./details";
import {
  isInstalledStatus,
  resolveAddonUpdate,
  type AddonUpdate,
  type InstalledStatus,
} from "./installed-state";
import { ManagePluginsButton } from "./manage-plugins";
import { isOfficialPlugin } from "./official-plugins";
import type { ReleasedExtension } from "./release-downloads";
import { usableDemo } from "./demo";
import { resolveDemoImage } from "./demo-media";
import { ExtensionDemoView } from "./demo-view";

export function BuiltExtensionSetup({ entry }: { entry: BuiltExtension }) {
  const { t } = useTranslation();
  const demo = useMemo(
    () => usableDemo(entry.demo, resolveDemoImage, entry.id),
    [entry.demo, entry.id],
  );
  return (
    <View style={styles.setup}>
      <ExtensionDemoView
        key={entry.id}
        demo={demo}
        extensionName={t(entry.name)}
        extensionVersion={entry.version}
      />
      {entry.agentOperations?.length ? (
        <>
          <Text style={settingsStyles.rowTitle}>{t("What agents can do")}</Text>
          {entry.agentOperations.map((operation) => (
            <Text key={operation.method} style={settingsStyles.rowHint}>
              {t(operation.title)}: {t(operation.description)}
            </Text>
          ))}
          <Text style={settingsStyles.rowHint}>
            {t(
              "Amble agents discover these operations while the extension is installed and enabled on a supported host.",
            )}
          </Text>
        </>
      ) : null}
      <Text style={settingsStyles.rowTitle}>{t("Requirements")}</Text>
      {entry.requirements.map((requirement) => (
        <Text key={requirement} style={settingsStyles.rowHint}>
          {t(requirement)}
        </Text>
      ))}
      <Text style={settingsStyles.rowTitle}>{t("Setup")}</Text>
      {entry.setup.map((step, index) => (
        <Text key={step} style={settingsStyles.rowHint}>
          {index + 1}. {t(step)}
        </Text>
      ))}
      <Text style={settingsStyles.rowHint}>
        {t(
          "Downloaded plugins run trusted code. Installation and enablement stay in Settings > Plugins on the selected computer. Native store apps do not execute downloaded plugins.",
        )}
      </Text>
    </View>
  );
}

export type DownloadStatus = "checking" | "unavailable" | "ready" | "missing";

/** Status line for an extension that is installed on the selected computer, else null. */
export function installedStatusText(status: InstalledStatus): string | null {
  switch (status.kind) {
    case "enabled":
      return "Installed and enabled on this computer";
    case "disabled":
      return "Installed but turned off. Choose Activate to use it.";
    case "failed":
      return "Installed, but it failed to start. Open Plugins to see its logs.";
    default:
      return null;
  }
}

export const INSTALLED_NOTE =
  "Activate, deactivate or remove it here. Reload and logs are in Settings > Plugins on the selected computer.";

/** What the detail header shows above the next action. Omitted where the identity is shown elsewhere. */
export interface ExtensionActionHeader {
  icon?: ReactNode;
  badge?: ReactNode;
  subtitle: string;
  summary: string;
}

export const INSTALL_NOTE =
  "Amble downloads it from the official release, checks its checksum, adds it to this computer and turns it on. Add-ons run trusted code.";

export const UPDATE_NOTE =
  "Amble downloads the new version from the official release, checks its checksum and replaces the copy on this computer. Its settings are kept, and nothing changes until you choose Update.";

export const OFFICIAL_INSTALL_NOTE =
  "This computer installs it from its public repository at a reviewed commit and turns it on. Plugins run trusted code.";

interface ActionState {
  entry: BuiltExtension;
  download?: ReleasedExtension;
  downloadStatus: DownloadStatus;
  installed: InstalledStatus;
  install: AddonInstallState;
  /** The selected computer can install this add-on in one step. */
  canInstall: boolean;
  /** A newer version than the one installed here, from the catalogue or the feed. */
  update: AddonUpdate | null;
  /** The selected computer can install that update in one step, after the person confirms. */
  canUpdate: boolean;
}

function actionStatusLabel(state: ActionState): string {
  const { entry, download, downloadStatus, installed, install, canInstall } = state;
  const installedText = installedStatusText(installed);
  if (installedText) return installedText;
  if (install.kind === "installing") return "Installing…";
  if (install.kind === "installed") return "Installed and turned on";
  if (entry.status === "held") return "Distribution on hold";
  if (download) return canInstall ? "Ready to install" : "Available to download";
  if (isOfficialPlugin(entry.id))
    return canInstall ? "Ready to install" : "Install it from Settings > Plugins";
  return {
    checking: "Checking release downloads…",
    unavailable: "Download availability unknown",
    ready: "Download not published",
    missing: "Release not published yet",
  }[downloadStatus];
}

function actionNote(state: ActionState): string {
  const { entry, download, installed, canInstall, canUpdate } = state;
  if (canUpdate) return UPDATE_NOTE;
  if (isInstalledStatus(installed)) return INSTALLED_NOTE;
  if (isOfficialPlugin(entry.id)) return OFFICIAL_INSTALL_NOTE;
  if (download && canInstall) return INSTALL_NOTE;
  if (download)
    return "Verify the checksum, then install the extracted folder through Settings > Plugins on the host computer.";
  return entry.reason;
}

function installLabel(install: AddonInstallState): string {
  if (install.kind === "installing") return "Installing…";
  if (install.kind === "failed") return "Try again";
  return "Install and turn on";
}

function ZipLinks({ download }: { download?: ReleasedExtension }) {
  const { t } = useTranslation();
  if (!download) return null;
  return (
    <>
      <RegistryLink label={t("Download ZIP only")} url={download.url} />
      <RegistryLink label={t("Verify checksum")} url={download.checksums} />
    </>
  );
}

function DownloadOnlyLinks({
  serverId,
  name,
  download,
  official,
  isInstalled,
}: {
  serverId?: string;
  name: string;
  download?: ReleasedExtension;
  official: boolean;
  isInstalled: boolean;
}) {
  const { t } = useTranslation();
  const manage = isInstalled ? <ManagePluginsButton serverId={serverId} name={name} /> : null;
  if (download)
    return (
      <>
        {manage}
        <RegistryLink
          label={t("Download extension")}
          url={download.url}
          variant={isInstalled ? "outline" : "default"}
        />
        <RegistryLink label={t("Verify checksum")} url={download.checksums} />
      </>
    );
  if (official) return manage;
  return (
    <>
      {manage}
      <RegistryLink
        label={t("View release downloads")}
        url="https://github.com/AmbleCode/amble-releases/releases"
      />
    </>
  );
}

/** One emphasized next action: manage when installed, install when the computer can, else download. */
function ExtensionActionButtons({
  state,
  serverId,
  onInstall,
  manager,
}: {
  state: ActionState;
  serverId?: string;
  onInstall(): void;
  manager: ReturnType<typeof useAddonManage>;
}) {
  const { t } = useTranslation();
  const { entry, download, installed, install, canInstall, update, canUpdate } = state;
  const isInstalled = isInstalledStatus(installed);
  const installing = install.kind === "installing";
  const updateButton =
    canUpdate && update ? (
      <Button
        variant="default"
        leftIcon={Download}
        loading={installing}
        disabled={installing}
        onPress={onInstall}
        accessibilityLabel={t("Update {{name}} to version {{version}}", {
          name: t(entry.name),
          version: update.version,
        })}
      >
        {install.kind === "failed"
          ? t("Try again")
          : t("Update to {{version}}", { version: update.version })}
      </Button>
    ) : null;
  const busyAction = manager.state.kind === "busy" ? manager.state.action : null;
  const managing = busyAction !== null;
  const enabled =
    installed.kind === "enabled" || installed.kind === "failed" || installed.kind === "disabled"
      ? installed.plugin.enabled
      : false;
  const toggle = useCallback(() => manager.setEnabled(!enabled), [enabled, manager]);
  if (isInstalled && manager.supported)
    return (
      <>
        {updateButton}
        <Button
          variant={updateButton ? "outline" : "default"}
          loading={busyAction === "toggle"}
          disabled={managing}
          onPress={toggle}
          accessibilityLabel={t(enabled ? "Deactivate {{name}}" : "Activate {{name}}", {
            name: t(entry.name),
          })}
        >
          {t(enabled ? "Deactivate" : "Activate")}
        </Button>
        <Button
          variant="outline"
          loading={busyAction === "remove"}
          disabled={managing}
          onPress={manager.remove}
          accessibilityLabel={t("Remove {{name}}", { name: t(entry.name) })}
        >
          {t("Remove")}
        </Button>
      </>
    );
  const manage = isInstalled ? <ManagePluginsButton serverId={serverId} name={entry.name} /> : null;
  if (entry.status === "held") return manage;
  if (updateButton)
    return (
      <>
        {updateButton}
        {manage}
      </>
    );
  const official = isOfficialPlugin(entry.id);
  if (canInstall && (download || official))
    return (
      <>
        <Button
          variant="default"
          leftIcon={Download}
          loading={installing}
          disabled={installing}
          onPress={onInstall}
          accessibilityLabel={t("Install and turn on {{name}}", { name: t(entry.name) })}
        >
          {t(installLabel(install))}
        </Button>
        <ZipLinks download={download} />
      </>
    );
  return (
    <DownloadOnlyLinks
      serverId={serverId}
      name={entry.name}
      download={download}
      official={official}
      isInstalled={isInstalled}
    />
  );
}

/**
 * The next action for a built product: manage it when installed; install and turn it on
 * in one step when the selected computer can download it; otherwise offer the manual
 * download, or say plainly that none is published.
 */
export function ExtensionActionPanel({
  entry,
  download: released,
  downloadStatus = "ready",
  installed = { kind: "unknown" },
  serverId,
  header,
  onInstalled,
}: {
  entry: BuiltExtension;
  download?: ReleasedExtension;
  downloadStatus?: DownloadStatus;
  installed?: InstalledStatus;
  serverId?: string;
  header?: ExtensionActionHeader;
  onInstalled?: () => void;
}) {
  const { t } = useTranslation();
  // An official plugin comes from its repository, so no release archive is offered for it.
  const download = isOfficialPlugin(entry.id) ? undefined : released;
  const addon = useAddonInstall({ serverId, entry, download, onInstalled });
  const manager = useAddonManage({
    serverId,
    id: entry.id,
    name: t(entry.name),
    onChanged: onInstalled,
  });
  // Only a known "not installed" state offers the one-step install; otherwise the host could
  // refuse a duplicate, and the manual links stay available.
  const canInstall = addon.supported && installed.kind === "not-installed";
  // An update goes through the same verified download; the host replaces only its own earlier
  // release install of this add-on, and only with a newer version.
  const update = useMemo(
    () => resolveAddonUpdate(installed, entry.id, entry.version),
    [entry.id, entry.version, installed],
  );
  const canUpdate = addon.supported && update !== null;
  const state = useMemo<ActionState>(
    () => ({
      entry,
      download,
      downloadStatus,
      installed,
      install: addon.state,
      canInstall,
      update,
      canUpdate,
    }),
    [addon.state, canInstall, canUpdate, download, downloadStatus, entry, installed, update],
  );
  let statusLabel = t(actionStatusLabel(state));
  if (update && addon.state.kind === "installing") statusLabel = t("Updating…");
  else if (update)
    statusLabel = t("Version {{version}} is available. This computer has {{installed}}.", {
      version: update.version,
      installed: update.installedVersion,
    });
  const installFailure = addon.state.kind === "failed" ? addon.state.message : null;
  const manageFailure = manager.state.kind === "failed" ? manager.state.message : null;
  const failure = installFailure ?? manageFailure;
  const status = useMemo(
    () => (
      <View style={styles.status}>
        <Text style={settingsStyles.rowTitle} accessibilityLiveRegion="polite">
          {statusLabel}
        </Text>
        {failure ? (
          <Text accessibilityLiveRegion="polite" style={settingsStyles.rowError}>
            {failure}
          </Text>
        ) : null}
      </View>
    ),
    [failure, statusLabel],
  );
  const actions = useMemo(
    () => (
      <ExtensionActionButtons
        state={state}
        serverId={serverId}
        onInstall={addon.install}
        manager={manager}
      />
    ),
    [addon.install, manager, serverId, state],
  );
  return (
    <CuratedExtensionCard
      identity={Boolean(header)}
      name={t(entry.name)}
      subtitle={header?.subtitle ?? ""}
      description={header?.summary ?? ""}
      icon={header?.icon}
      badge={header?.badge}
      status={status}
      actions={actions}
      note={t(actionNote(state))}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  setup: { gap: theme.spacing[2], minWidth: 0 },
  status: { gap: theme.spacing[1], minWidth: 0 },
}));
