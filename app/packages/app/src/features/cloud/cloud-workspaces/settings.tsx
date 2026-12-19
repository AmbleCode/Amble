import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SettingsPlainRows } from "@/components/settings/plain-rows";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type {
  CloudComputer,
  CloudEnvironment,
  CloudGithubInstallation,
} from "@getpaseo/protocol/cloud-workspaces";
import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";
import {
  SettingsCard,
  SettingsCollapsibleRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { pairAccountHostOffer } from "@/features/account-billing/account";
import { getDesktopDaemonStatus, shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { selectHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import { PairLinkModal } from "@/hosts/add-host/internal/pair-link-modal";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import { cloudOwnerPairingUrl } from "./pairing";
import { CloudTransferChooser } from "./transfer-chooser";
import { type CloudWorkspacesClient } from "./client";
import { createDefaultCloudWorkspacesClient } from "./default-client";
import { cloudErrorMessage, cloudWakeFailureMessage } from "./errors";
import { cloudBudgetCents } from "./draft";
import { CloudCreateForm } from "./create-form";
import { CloudRestoreSection } from "./restore-section";
import { CloudExportSection } from "./export-section";
import { setCloudProjectSyncForSource } from "./project-sync";
import {
  cloudDefaultCreateDisabledReason,
  cloudListedComputers,
  formatCloudMoney,
  type CloudComputersModel,
  type CloudComputersState,
  type CloudStorageNotice,
  type CloudWakeState,
} from "./model";
import { useCloudComputersModel } from "./use-model";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";

export interface CloudComputersSettingsProps {
  client?: CloudWorkspacesClient | null;
  onConnect?(offer: HostDirectoryOffer): Promise<void>;
  /**
   * Draws the control that turns Cloud on while the account has no cloud computer and can create
   * one. The page uses it for its setup steps; without it the control keeps its usual row.
   */
  renderSetup?(control: ReactNode): ReactNode;
}

const TRANSITIONAL_STATUSES = new Set<CloudComputer["status"]>([
  "creating",
  "starting",
  "stopping",
  "deleting",
]);

function primaryCloudComputer(state: CloudComputersState): CloudComputer | null {
  const current = state.data?.computers.filter(
    (computer) => computer.status !== "deleted" && computer.status !== "deleting",
  );
  if (!current?.length) return null;
  return (
    current.find(
      (computer) => computer.status === "running" || TRANSITIONAL_STATUSES.has(computer.status),
    ) ?? current[0]
  );
}

function cloudSwitchValue(computer: CloudComputer | null): boolean {
  return computer ? ["creating", "starting", "running"].includes(computer.status) : false;
}

const PROJECT_SYNC_CONSENT =
  "Your most recent projects are also copied to this cloud computer and kept up to date so your phone can continue them. Secrets, dependencies and large files are skipped. Turning this switch off stops syncing.";

/**
 * The local computer that owns automatic project sync, or null when this device
 * has no local host or the host does not advertise the capability. Sync is never
 * offered, described or requested otherwise.
 */
async function projectSyncSource(): Promise<string | null> {
  if (!shouldUseDesktopDaemon()) return null;
  try {
    const serverId = (await getDesktopDaemonStatus()).serverId.trim();
    return serverId && selectHostFeature(useSessionStore.getState(), serverId, "cloudProjectSync")
      ? serverId
      : null;
  } catch {
    return null;
  }
}

/**
 * Ends the switch-owned consent. Disable carries no mounted fence: turning the
 * switch off, stopping or deleting must still end sync while the panel closes.
 */
async function stopCloudProjectSync(
  client: CloudWorkspacesClient | null,
  computerId: string,
): Promise<void> {
  if (!client) return;
  const sourceServerId = await projectSyncSource();
  if (!sourceServerId) return;
  await setCloudProjectSyncForSource({
    enabled: false,
    sourceServerId,
    cloudComputerId: computerId,
    client,
    isCurrent: () => true,
  }).catch(() => undefined);
}

/**
 * Stop a cloud computer through one review. The switch and the row share this so
 * active or unknown work is never interrupted by a different confirmation path.
 */
async function reviewAndStopCloud(
  requested: CloudComputer,
  model: CloudComputersModel,
  stopSync: (computerId: string) => Promise<void>,
) {
  await model.withReview(async () => {
    // The press may have waited for a check, so review the computer as it is now.
    const computer =
      model.getState().data?.computers.find((item) => item.id === requested.id) ?? null;
    if (!computer || ["stopped", "stopping", "deleted", "deleting"].includes(computer.status))
      return;
    const tasks = computer.activeTasks;
    const unknownWorkload = tasks === null;
    if (unknownWorkload) {
      if (
        await confirmDialog({
          title: `Stop ${computer.name} without task status?`,
          message:
            "Task status is unavailable. Force stopping can interrupt tasks and lose unflushed work, and running terminals and background processes end. Project files, conversation history and the disk retain their last saved state.",
          confirmLabel: "Force stop computer",
          cancelLabel: "Cancel",
          destructive: true,
        })
      ) {
        await model.setFallback(false);
        await stopSync(computer.id);
        await model.lifecycle(computer, "stop", {
          confirmStopActiveTasks: true,
          confirmStopUnknownWorkload: true,
        });
      }
    } else if (
      await confirmDialog({
        title: `Stop ${computer.name}?`,
        message: `${tasks > 0 ? `${tasks} active task${tasks === 1 ? "" : "s"} currently reported. Stopping interrupts active tasks. ` : ""}Running terminals and background processes end when it stops. Project files, conversation history and the disk are kept, and starting it again resumes from them.`,
        confirmLabel: "Stop computer",
        cancelLabel: "Keep running",
        destructive: tasks > 0,
      })
    ) {
      await model.setFallback(false);
      await stopSync(computer.id);
      await model.lifecycle(computer, "stop", { confirmStopActiveTasks: tasks > 0 });
    }
  });
}

/** Account lifecycle control remains reachable when the selected development PC is off. */
export function CloudComputersSettings(props: CloudComputersSettingsProps) {
  const [fallback] = useState(createDefaultCloudWorkspacesClient);
  const client = props.client === undefined ? fallback : props.client;
  const [scope, setScope] = useState({ client, version: 0 });
  if (scope.client !== client) setScope({ client, version: scope.version + 1 });
  return (
    <CloudComputersAccountScope
      key={scope.version}
      client={client}
      onConnect={props.onConnect ?? pairAccountHostOffer}
      renderSetup={props.renderSetup}
    />
  );
}

function CloudComputersAccountScope(props: {
  client: CloudWorkspacesClient | null;
  onConnect(offer: HostDirectoryOffer): Promise<void>;
  renderSetup: CloudComputersSettingsProps["renderSetup"];
}) {
  const { model, state, revision } = useCloudComputersModel(props.client);
  return <CloudComputersPanel key={revision} {...props} model={model} state={state} />;
}

function CloudComputersPanel({
  client,
  onConnect,
  renderSetup,
  model,
  state,
}: {
  client: CloudWorkspacesClient | null;
  onConnect(offer: HostDirectoryOffer): Promise<void>;
  renderSetup: CloudComputersSettingsProps["renderSetup"];
  model: CloudComputersModel;
  state: CloudComputersState;
}) {
  const { t } = useTranslation();
  // Owned here, not by the row: creating the first computer replaces the setup steps with its card,
  // and project sync still has to start when that computer reports running.
  const run = useCloudRun({ model, state, client });
  const visible = usePanelVisible();
  const [pairingUrl, setPairingUrl] = useState<string | null>(null);
  const pairInvitation = useCallback(async (invitation: OwnerInvitation) => {
    setPairingUrl(cloudOwnerPairingUrl(invitation));
  }, []);
  const closePairing = useCallback(() => setPairingUrl(null), []);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const unavailable = state.phase === "unconfigured" || state.error === "CLOUD_SETUP_REQUIRED";
  const webAccessBlocked = state.error === "WEB_ACCESS_UNAVAILABLE";
  const statusRows = cloudStatusRows({ state, model, unavailable, size }).filter(Boolean);
  const setup =
    renderSetup && cloudNeedsSetup(state)
      ? renderSetup(<CloudSetupControl run={run} model={model} state={state} size={size} />)
      : null;
  return (
    <View testID="cloud-computers-settings">
      {webAccessBlocked ? (
        <SettingsSection title={t("ambleCloud.instances")}>
          <SettingsPlainRows>
            <SettingsRow
              label={t("ambleCloud.webAccessRequired")}
              hint={t("ambleCloud.webAccessHint")}
              testID="cloud-web-access-required"
              layout="stacked"
            >
              <Button size={size} variant="outline" disabled={!!state.busy} onPress={model.refresh}>
                {t("ambleCloud.checkWebAccess")}
              </Button>
            </SettingsRow>
          </SettingsPlainRows>
        </SettingsSection>
      ) : null}
      <PanelVisibilityProvider visible={visible && !webAccessBlocked}>
        <View
          style={webAccessBlocked ? styles.hidden : undefined}
          accessibilityElementsHidden={webAccessBlocked}
          importantForAccessibility={webAccessBlocked ? "no-hide-descendants" : "auto"}
        >
          {!webAccessBlocked && statusRows.length ? (
            <SettingsSection title="Status" testID="cloud-status">
              <SettingsPlainRows>{statusRows}</SettingsPlainRows>
            </SettingsSection>
          ) : null}
          {setup ?? (
            <CloudComputerSection
              run={run}
              model={model}
              state={state}
              client={client}
              size={size}
              // The setup steps may take this place as soon as the first read arrives.
              hidden={!!renderSetup && state.phase === "loading" && !state.data}
              unavailable={unavailable}
              onConnect={onConnect}
              pairInvitation={pairInvitation}
            />
          )}
          {state.createOpen ? (
            <CloudCreateForm key={state.draftKey} model={model} state={state} />
          ) : null}
          {state.data ? <CloudUsage state={state} model={model} /> : null}
          {!unavailable && cloudGithubShown(state, !!setup) ? (
            <CloudGithubSection model={model} state={state} size={size} />
          ) : null}
          {state.environments.length ? (
            <SettingsSection
              title="Cloud environments"
              info="Reusable repository, region, variable and sealed-secret settings saved from a cloud computer."
            >
              <SettingsCard>
                {state.environments.map((environment) => (
                  <CloudEnvironmentRow
                    key={environment.id}
                    environment={environment}
                    model={model}
                    state={state}
                    size={size}
                  />
                ))}
              </SettingsCard>
            </SettingsSection>
          ) : null}
          {pairingUrl ? (
            <PairLinkModal
              visible={!webAccessBlocked}
              initialUrl={pairingUrl}
              onClose={closePairing}
            />
          ) : null}
        </View>
      </PanelVisibilityProvider>
    </View>
  );
}

/**
 * Whether the account can create a cloud computer and has none. Read from the last loaded
 * inventory, because every background refresh passes through the loading phase.
 */
function cloudNeedsSetup(state: CloudComputersState): boolean {
  return (
    state.phase !== "unconfigured" &&
    !!state.data &&
    !!state.catalog?.available &&
    !state.notice &&
    cloudListedComputers(state).length === 0
  );
}

/** Private repositories matter once there is a computer, or one being set up by hand. */
function cloudGithubShown(state: CloudComputersState, settingUp: boolean): boolean {
  return !settingUp || state.createOpen || state.github.length > 0;
}

function CloudCustomSetupRow({
  model,
  state,
  size,
  label,
}: {
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
  label: string;
}) {
  const openCreate = useCallback(() => model.setCreateOpen(true), [model]);
  return (
    <SettingsRow label={label} hint="Choose its project, region, size and storage." stackOnCompact>
      <Button
        size={size}
        variant="outline"
        disabled={!!state.busy || !!state.unknown}
        onPress={openCreate}
      >
        Add cloud computer
      </Button>
    </SettingsRow>
  );
}

function CloudSetupControl({
  run,
  model,
  state,
  size,
}: {
  run: CloudRun;
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
}) {
  return (
    <SettingsCard>
      <CloudRunRow run={run} />
      <CloudCustomSetupRow model={model} state={state} size={size} label="Set it up yourself" />
    </SettingsCard>
  );
}

/** The account's cloud computers, led by the switch that runs the main one. */
function CloudComputerSection({
  run,
  model,
  state,
  client,
  size,
  hidden,
  unavailable,
  onConnect,
  pairInvitation,
}: {
  run: CloudRun;
  model: CloudComputersModel;
  state: CloudComputersState;
  client: CloudWorkspacesClient | null;
  size: "md" | "sm";
  hidden: boolean;
  unavailable: boolean;
  onConnect(offer: HostDirectoryOffer): Promise<void>;
  pairInvitation(invitation: OwnerInvitation): Promise<void>;
}) {
  const refresh = useMemo(
    () =>
      client && !unavailable ? (
        <Button
          size={size}
          variant="ghost"
          disabled={!!state.busy}
          onPress={model.refresh}
          accessibilityLabel="Refresh cloud computers"
        >
          Refresh
        </Button>
      ) : undefined,
    [client, unavailable, size, state.busy, model],
  );
  if (hidden) return null;
  const computers = unavailable ? [] : cloudListedComputers(state);
  return (
    <SettingsSection
      title="Cloud computer"
      info="Your phone uses this computer while it can reach it, and the cloud computer when it can't. Files move only through Transfer work."
      trailing={refresh}
    >
      <SettingsCard>
        <CloudRunRow run={run} />
        {!unavailable && state.notice ? <CloudStorageNoticeRow notice={state.notice} /> : null}
        {computers.map((computer) => (
          <CloudComputerRow
            key={computer.id}
            computer={computer}
            model={model}
            state={state}
            client={client}
            onConnect={onConnect}
            pairInvitation={pairInvitation}
          />
        ))}
        {!unavailable && state.catalog?.available ? (
          <CloudCustomSetupRow
            model={model}
            state={state}
            size={size}
            label="Add a cloud computer"
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

interface CloudRun {
  value: boolean;
  disabled: boolean;
  hint: string;
  onValueChange(next: boolean): void;
}

/** The one switch that creates, starts and stops the account's main cloud computer. */
function useCloudRun({
  model,
  state,
  client,
}: {
  model: CloudComputersModel;
  state: CloudComputersState;
  client: CloudWorkspacesClient | null;
}): CloudRun {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const setSync = useCallback(
    async (enabled: boolean, computerId: string, sourceServerId: string | null) => {
      if (!client || !sourceServerId) return;
      // The switch result must not depend on sync: the computer keeps running and
      // Transfer work shows the host-reported sync state.
      await setCloudProjectSyncForSource({
        enabled,
        sourceServerId,
        cloudComputerId: computerId,
        client,
        isCurrent: () => mounted.current,
      }).catch(() => undefined);
    },
    [client],
  );
  // Sync is requested once the cloud computer reports running, not at create or start.
  const pendingSync = useRef<{ computerId: string; sourceServerId: string } | null>(null);
  const stopSync = useCallback(
    (computerId: string) => stopCloudProjectSync(client, computerId),
    [client],
  );
  const primary = primaryCloudComputer(state);
  const primaryId = primary?.id;
  const primaryRunning = primary?.status === "running";
  useEffect(() => {
    const pending = pendingSync.current;
    if (!pending || !primaryRunning || pending.computerId !== primaryId) return;
    pendingSync.current = null;
    void setSync(true, pending.computerId, pending.sourceServerId);
  }, [primaryId, primaryRunning, setSync]);
  const value = cloudSwitchValue(primary);
  const transitional = primary ? TRANSITIONAL_STATUSES.has(primary.status) : false;
  const needsAttention = primary ? ["failed", "unknown"].includes(primary.status) : false;
  const missingSetup =
    !primary && state.phase === "ready" && !!cloudDefaultCreateDisabledReason(state);
  const disabled =
    state.phase !== "ready" ||
    !!state.busy ||
    !!state.unknown ||
    transitional ||
    needsAttention ||
    missingSetup;
  const toggle = useCallback(
    async (next: boolean) => {
      if (!next) {
        if (primary) await reviewAndStopCloud(primary, model, stopSync);
        return;
      }
      if (primary) {
        if (primary.status === "running") return;
        if (primary.status !== "stopped") return;
        const syncSource = await projectSyncSource();
        await model.withReview(async () => {
          if (
            await confirmDialog({
              title: `Start ${primary.name}?`,
              message: `The cloud computer stays available until you turn this switch off. Project files and history remain on its storage.${
                syncSource
                  ? `

${PROJECT_SYNC_CONSENT}`
                  : ""
              }`,
              confirmLabel: "Start cloud computer",
              cancelLabel: "Keep off",
            })
          ) {
            await model.setFallback(true);
            await model.lifecycle(primary, "start");
            if (!model.getState().error && syncSource)
              pendingSync.current = { computerId: primary.id, sourceServerId: syncSource };
          }
        });
        return;
      }
      const review = model.reviewDefaultCreate();
      if (!review) return;
      const syncSource = await projectSyncSource();
      await model.withReview(async () => {
        if (
          await confirmDialog({
            title: "Run Amble in the Cloud?",
            message: `To use it from your phone, sign in to the same account on your phone. Your phone connects to this cloud computer when this computer is off.${
              syncSource
                ? `

${PROJECT_SYNC_CONSENT}`
                : ""
            }`,
            confirmLabel: "Create and start",
            cancelLabel: "Not now",
          })
        ) {
          await model.setFallback(true);
          const created = await model.enableDefault(review);
          if (created && syncSource)
            pendingSync.current = { computerId: created.id, sourceServerId: syncSource };
        }
      });
    },
    [model, primary, stopSync],
  );
  const handleValueChange = useCallback(
    (next: boolean) => {
      void toggle(next);
    },
    [toggle],
  );
  const computers = state.data?.computers.filter(
    (computer) => computer.status !== "deleted" && computer.status !== "deleting",
  );
  const hint =
    primary && computers && computers.length > 1
      ? `Controls ${primary.name}. ${cloudRunHint(state, primary)}`
      : cloudRunHint(state, primary);
  return { value, disabled, hint, onValueChange: handleValueChange };
}

function CloudRunRow({ run }: { run: CloudRun }) {
  return (
    <SettingsRow label="Run Amble in the Cloud" hint={run.hint}>
      <Switch
        value={run.value}
        onValueChange={run.onValueChange}
        disabled={run.disabled}
        accessibilityLabel="Run Amble in the Cloud"
        accessibilityHint={run.hint}
        testID="cloud-run-switch"
      />
    </SettingsRow>
  );
}

function cloudRunHint(state: CloudComputersState, primary: CloudComputer | null): string {
  const phone = " Sign in to the same account on your phone to use it there.";
  if (state.phase === "unconfigured") {
    return "This build has no cloud service set up. Your local projects still work.";
  }
  if (!primary) {
    if (state.phase === "loading") return "Checking cloud availability...";
    if (state.error && state.error !== "CLOUD_CONFLICT")
      return "Cloud status is unavailable. Your local projects still work.";
    if (state.catalog && !state.catalog.available) {
      return "New cloud computers aren't available right now. Your local projects still work.";
    }
    return (
      cloudDefaultCreateDisabledReason(state) ??
      `Create a cloud computer that your phone can use when this computer is off.${phone}`
    );
  }
  switch (primary.status) {
    case "running":
      return `Available to your phone when this computer is off. Amble keeps using this computer while it is on.${phone}`;
    case "creating":
      return "Creating the cloud computer...";
    case "starting":
      return "Starting the cloud computer...";
    case "stopping":
      return "Stopping the cloud computer...";
    case "stopped":
      return `Turn on to make the cloud computer available to your phone.${phone}`;
    case "failed":
      return "The cloud computer needs attention. Open More to check or remove it.";
    case "unknown":
      return state.autoCheck.phase === "exhausted"
        ? "Amble could not confirm the cloud computer's status. Open More to retry."
        : "Checking the cloud computer...";
    case "deleting":
      return "Deleting the cloud computer...";
    case "deleted":
      return "This cloud computer was deleted. Turn on to create a new one.";
  }
}

function wakeFailureShown(state: CloudComputersState): boolean {
  const wake = state.wake;
  if (!wake || (wake.phase !== "failed" && wake.phase !== "timeout")) return false;
  return state.data?.computers.some((computer) => computer.id === wake.computerId) === true;
}

/** A refused change is not an outage: the computers have already been read again. */
function CloudErrorRow({ error }: { error: NonNullable<CloudComputersState["error"]> }) {
  if (error !== "CLOUD_CONFLICT")
    return <SettingsRow label="Cloud status unavailable" error={cloudErrorMessage(error)} />;
  return (
    <SettingsRow
      label="Nothing was changed"
      hint="The cloud computer had changed or is still busy. Check it below, then try again."
      testID="cloud-conflict"
    />
  );
}

function CloudStorageNoticeRow({ notice }: { notice: CloudStorageNotice }) {
  const deleted = notice.kind === "storage-deleted";
  return (
    <SettingsRow
      label={deleted ? "Storage deleted" : "Storage was already deleted"}
      hint={
        deleted
          ? `${notice.name} and its storage were deleted, so it is no longer listed.`
          : `${notice.name} had no storage left, so it is no longer listed.`
      }
      testID="cloud-storage-notice"
    />
  );
}

function cloudStatusRows({
  state,
  model,
  unavailable,
  size,
}: {
  state: CloudComputersState;
  model: CloudComputersModel;
  unavailable: boolean;
  size: "md" | "sm";
}) {
  return [
    unavailable ? (
      <SettingsRow
        key="unconfigured"
        label="Cloud Computers unavailable"
        hint="This build has no cloud service set up. Your local projects still work."
        testID="cloud-unconfigured"
      />
    ) : null,
    !unavailable && state.phase === "loading" && !state.data ? (
      <SettingsRow
        key="loading"
        label="Loading cloud computers..."
        hint="Your local projects still work while this loads."
      />
    ) : null,
    !unavailable && state.error && !wakeFailureShown(state) ? (
      <CloudErrorRow key="error" error={state.error} />
    ) : null,
    state.unknown ? (
      <SettingsRow
        key="unknown"
        label="Operation result unknown"
        hint={
          state.autoCheck.phase === "exhausted"
            ? "Amble stopped checking. Recover the same operation result; its original request ID is kept."
            : "Amble is checking this in the background."
        }
        layout="stacked"
      >
        <Button
          size={size}
          variant="outline"
          disabled={!!state.busy}
          onPress={model.recoverUnknown}
        >
          Recover operation result
        </Button>
      </SettingsRow>
    ) : null,
    !unavailable && state.catalog && !state.catalog.available ? (
      <SettingsRow
        key="provisioning"
        label="New cloud computers aren't available right now"
        hint="Try again later. Your local projects still work."
      />
    ) : null,
  ];
}

function cloudStatusLabel(status: CloudComputer["status"]): string {
  if (status === "failed") return "Needs attention";
  if (status === "unknown") return "Checking";
  return `${status[0]!.toUpperCase()}${status.slice(1)}`;
}

function cloudStatusVariant(status: CloudComputer["status"]) {
  if (status === "running") return "success";
  if (["failed", "unknown"].includes(status)) return "warning";
  return "muted";
}

function cloudCheckpointHint(computer: CloudComputer): string {
  if (!computer.lastCheckpoint) return "No successful checkpoint reported";
  if (computer.lastImportedCheckpoint === undefined) return "Cloud import status unavailable";
  return computer.lastImportedCheckpoint?.revision === computer.lastCheckpoint.revision
    ? "Files ready in cloud"
    : "Files sent; waiting for the cloud computer to import them";
}

function CloudGithubSection({
  model,
  state,
  size,
}: {
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
}) {
  const connect = useCallback(() => {
    void model.connectGithub().then((url) => (url ? openExternalUrl(url) : undefined));
  }, [model]);
  const blocked = !!state.busy || !!state.unknown || state.githubWaiting;
  return (
    <SettingsSection
      title="GitHub"
      info="Let your cloud computers clone your private repositories. Amble gets read-only access to only the repositories you choose on GitHub, and uses a one-hour token for each clone. Nothing is saved on the computer."
    >
      <SettingsCard>
        {state.github.map((installation) => (
          <CloudGithubRow
            key={installation.installationId}
            installation={installation}
            model={model}
            state={state}
            size={size}
          />
        ))}
        <SettingsRow
          label={state.github.length ? "Connect another account" : "Connect GitHub"}
          hint={
            state.githubWaiting
              ? "Finish on GitHub, then come back. This updates by itself."
              : "Opens GitHub, where you choose which repositories Amble can read."
          }
          testID="cloud-github-connect-row"
        >
          <Button size={size} variant="outline" disabled={blocked} onPress={connect}>
            {state.githubWaiting ? "Waiting for GitHub..." : "Connect GitHub"}
          </Button>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

function CloudGithubRow({
  installation,
  model,
  state,
  size,
}: {
  installation: CloudGithubInstallation;
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
}) {
  const disconnect = useCallback(() => {
    void model.withReview(async () => {
      if (
        await confirmDialog({
          title: `Disconnect ${installation.login}?`,
          message:
            "Cloud computers will stop being able to clone its private repositories. Amble stays installed on GitHub until you remove it there.",
          confirmLabel: "Disconnect",
          cancelLabel: "Cancel",
          destructive: true,
        })
      )
        await model.disconnectGithub(installation);
    });
  }, [model, installation]);
  return (
    <SettingsRow
      label={installation.login}
      hint={`Read-only access. Connected ${new Date(installation.connectedAt).toLocaleDateString()}.`}
      testID={`cloud-github-${installation.login}`}
    >
      <Button
        size={size}
        variant="ghost"
        disabled={!!state.busy || !!state.unknown}
        onPress={disconnect}
      >
        Disconnect
      </Button>
    </SettingsRow>
  );
}

function CloudEnvironmentRow({
  environment,
  model,
  state,
  size,
}: {
  environment: CloudEnvironment;
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
}) {
  const remove = useCallback(() => void model.deleteEnvironment(environment), [model, environment]);
  return (
    <SettingsRow
      label={environment.name}
      hint={`${environment.region} · ${environment.repositoryUrl ?? "Empty project"} · ${environment.variableCount} variables · ${environment.secretCount} secrets`}
    >
      <Button
        size={size}
        variant="ghost"
        disabled={!!state.busy || !!state.unknown}
        onPress={remove}
      >
        Delete
      </Button>
    </SettingsRow>
  );
}

function CloudResizeButtons({
  computer,
  model,
  state,
  size,
  busy,
}: {
  computer: CloudComputer;
  model: CloudComputersModel;
  state: CloudComputersState;
  size: "md" | "sm";
  busy: boolean;
}) {
  const sizes = useMemo(() => state.catalog?.sizes ?? [], [state.catalog]);
  const current = sizes.find((item) => item.id === computer.sizeId);
  const choose = useCallback(
    (sizeId: string) => {
      const next = sizes.find((item) => item.id === sizeId);
      if (!next) return;
      const rate = (cents: number | null) =>
        cents === null ? "price unavailable" : `${formatCloudMoney(cents)}/hour`;
      void model.withReview(async () => {
        if (
          await confirmDialog({
            title: `Change ${computer.name} to ${next.label}?`,
            message: `${current ? `${current.label} · ${rate(current.computeHourlyCents)} now. ` : ""}${next.label} · ${rate(next.computeHourlyCents)} from the next start. ${next.cpus} CPU, ${Math.round(next.memoryMiB / 1024)} GiB memory. Storage and files are unchanged.`,
            confirmLabel: `Change to ${next.label}`,
            cancelLabel: "Cancel",
          })
        )
          await model.lifecycle(computer, "resize", { sizeId });
      });
    },
    [computer, current, model, sizes],
  );
  if (computer.status !== "stopped") return null;
  const others = sizes.filter((item) => item.id !== computer.sizeId);
  if (!others.length) return null;
  return (
    <>
      {others.map((item) => (
        <CloudResizeChoice
          key={item.id}
          id={item.id}
          label={item.label}
          size={size}
          busy={busy}
          onChoose={choose}
        />
      ))}
    </>
  );
}

function CloudResizeChoice({
  id,
  label,
  size,
  busy,
  onChoose,
}: {
  id: string;
  label: string;
  size: "md" | "sm";
  busy: boolean;
  onChoose(id: string): void;
}) {
  const press = useCallback(() => onChoose(id), [id, onChoose]);
  return (
    <Button
      size={size}
      variant="ghost"
      disabled={busy}
      onPress={press}
      testID={`cloud-resize-${id}`}
    >
      {`Resize to ${label}`}
    </Button>
  );
}

function CloudSaveEnvironmentButton({
  computer,
  model,
  size,
  busy,
}: {
  computer: CloudComputer;
  model: CloudComputersModel;
  size: "md" | "sm";
  busy: boolean;
}) {
  const save = useCallback(
    () => void model.saveEnvironment(computer, computer.name),
    [model, computer],
  );
  return (
    <Button size={size} variant="ghost" disabled={busy} onPress={save}>
      Save as environment
    </Button>
  );
}

/** One plain-language line for the card; the badge carries the raw status. */
function cloudComputerStatusLine(
  computer: CloudComputer,
  autoCheck: CloudComputersState["autoCheck"],
  queuedReview = false,
): string {
  if (queuedReview) return "Finishing a status check, then Amble will ask you to confirm the stop.";
  switch (computer.status) {
    case "running":
      return computer.connectionReady ? "Ready to use." : "On. Getting the connection ready...";
    case "stopped":
      return "Off.";
    case "creating":
      return "Creating...";
    case "starting":
      return "Starting...";
    case "stopping":
      return autoCheck.phase === "exhausted"
        ? "Amble could not confirm it stopped. Open More to retry."
        : "Stopping. Amble checks until it is off.";
    case "deleting":
      return "Deleting...";
    case "deleted":
      return "Deleted.";
    case "failed":
      return "Needs attention. Stop it to reset, or open More.";
    case "unknown":
      return autoCheck.phase === "exhausted"
        ? "Amble could not confirm its status. Open More to retry."
        : "Checking its status...";
  }
}

/** The one button the card leads with, or null when there is nothing safe to press. */
type CloudPrimaryAction =
  | { kind: "start" | "stop"; label: string }
  | { kind: "wait"; label: string };

function cloudPrimaryAction(
  computer: CloudComputer,
  waking: boolean,
  stopping: boolean,
): CloudPrimaryAction | null {
  switch (computer.status) {
    case "stopped":
      return { kind: "start", label: waking ? "Starting..." : "Start" };
    case "running":
      return { kind: "stop", label: stopping ? "Stopping..." : "Stop" };
    case "creating":
      return { kind: "wait", label: "Creating..." };
    case "starting":
      return { kind: "wait", label: "Starting..." };
    case "stopping":
      return { kind: "wait", label: "Stopping..." };
    case "deleting":
      return { kind: "wait", label: "Deleting..." };
    case "failed":
      return { kind: "stop", label: stopping ? "Stopping..." : "Stop" };
    case "unknown":
      // Amble checks on its own in the background. Stop (with its force review) stays available
      // between checks so a stuck computer is never locked for the whole backoff window.
      return { kind: "stop", label: stopping ? "Stopping..." : "Stop" };
    case "deleted":
      return null;
  }
}

function hasMoreActions(computer: CloudComputer): boolean {
  return computer.status !== "deleted" || computer.storageGiB > 0;
}

// eslint-disable-next-line complexity -- the card's states and actions are one owner (start, stop, more, transfer, restore)
function CloudComputerRow({
  computer,
  model,
  state,
  client,
  onConnect,
  pairInvitation,
}: {
  computer: CloudComputer;
  model: CloudComputersModel;
  state: CloudComputersState;
  client: CloudWorkspacesClient | null;
  onConnect(offer: HostDirectoryOffer): Promise<void>;
  pairInvitation(invitation: OwnerInvitation): Promise<void>;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferMounted, setTransferMounted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const parentVisible = usePanelVisible();
  const wake = state.wake?.computerId === computer.id ? state.wake : null;
  const waking = wake?.phase === "starting" || wake?.phase === "connecting";
  const disabled = !!state.busy || !!state.unknown || state.phase !== "ready" || waking;
  // Stop waits for a running check and recovers an unrecovered result first (model.withReview),
  // so only a person's own change, a review already open or a queued stop holds it back.
  const stopDisabled =
    state.phase !== "ready" ||
    waking ||
    state.queuedReview ||
    (!!state.busy && state.busy !== "reconcile");
  const stopSync = useCallback(
    (computerId: string) => stopCloudProjectSync(client, computerId),
    [client],
  );
  const stop = useCallback(() => {
    void reviewAndStopCloud(computer, model, stopSync);
  }, [computer, model, stopSync]);
  const remove = useCallback(
    async (deleteStorage: boolean) => {
      // A delete is already running or just finished; ignore the extra tap.
      if (model.getState().deleteLocked) return;
      await model.withReview(async () => {
        if (
          await confirmDialog({
            title: `Delete ${computer.name}?`,
            message: `${
              computer.status === "unknown"
                ? "Amble cannot confirm this computer's current status, so the delete is sent as a best effort. "
                : ""
            }${
              deleteStorage
                ? "Permanently deletes this computer and its persistent project files, history and state. Return or export your work first. This cannot be undone."
                : "Deletes the cloud computer and keeps its persistent storage."
            }`,
            confirmLabel: deleteStorage ? "Delete computer and storage" : "Delete computer",
            cancelLabel: "Cancel",
            destructive: true,
          })
        ) {
          await stopCloudProjectSync(client, computer.id);
          await model.lifecycle(computer, "delete", { deleteStorage });
        }
      });
    },
    [client, computer, model],
  );
  const connect = useCallback(() => {
    void model.connection(computer, onConnect, pairInvitation);
  }, [computer, model, onConnect, pairInvitation]);
  const startAndConnect = useCallback(() => {
    void model.withReview(async () => {
      await model.setFallback(true);
      await model.startAndConnect(computer, onConnect, pairInvitation);
    });
  }, [computer, model, onConnect, pairInvitation]);
  const check = useCallback(() => {
    void model.lifecycle(computer, "reconcile");
  }, [computer, model]);
  const removeComputer = useCallback(() => {
    void remove(false);
  }, [remove]);
  const removeStorage = useCallback(() => {
    void remove(true);
  }, [remove]);
  const toggleTransfer = useCallback(() => {
    setTransferMounted(true);
    setTransferOpen(!transferOpen);
  }, [transferOpen]);
  const toggleMore = useCallback(() => setMoreOpen((open) => !open), []);
  const refreshAfterTransfer = useCallback(() => {
    void model.refresh();
  }, [model]);
  const statusLine = cloudComputerStatusLine(computer, state.autoCheck, state.queuedReview);
  const details = useMemo(
    () => (
      <View style={styles.details}>
        <StatusBadge
          label={cloudStatusLabel(computer.status)}
          variant={cloudStatusVariant(computer.status)}
        />
        <Text style={settingsStyles.rowHint}>{statusLine}</Text>
      </View>
    ),
    [computer.status, statusLine],
  );
  const busyHere = state.busyComputerId === computer.id;
  return (
    <SettingsRow
      label={computer.name}
      testID={`cloud-computer-${computer.id}`}
      layout="stacked"
      hint={details}
    >
      <CloudComputerActionBar
        computer={computer}
        size={size}
        wake={wake}
        disabled={disabled}
        stopDisabled={stopDisabled}
        stopping={(busyHere && state.busy === "stop") || state.queuedReview}
        moreOpen={moreOpen}
        onStart={startAndConnect}
        onStop={stop}
        onToggleMore={toggleMore}
      />
      {wake ? (
        <CloudWakeStatus wake={wake} size={size} disabled={disabled} onRetry={startAndConnect} />
      ) : null}
      <CloudExportSection client={client} computer={computer} visible={parentVisible} />
      {moreOpen && hasMoreActions(computer) ? (
        <CloudMoreActions
          computer={computer}
          model={model}
          state={state}
          client={client}
          size={size}
          disabled={disabled}
          connecting={busyHere && (state.busy === "connection" || state.busy === "connect")}
          transferOpen={transferOpen}
          onConnect={connect}
          onCheck={check}
          onRemove={removeComputer}
          onPurge={removeStorage}
          onToggleTransfer={toggleTransfer}
          onChanged={refreshAfterTransfer}
        />
      ) : null}
      <CloudTransferSection
        client={client}
        computer={computer}
        parentVisible={parentVisible}
        transferOpen={transferOpen}
        transferMounted={transferMounted}
        onChanged={refreshAfterTransfer}
      />
    </SettingsRow>
  );
}

function CloudTransferSection({
  client,
  computer,
  parentVisible,
  transferOpen,
  transferMounted,
  onChanged,
}: {
  client: CloudWorkspacesClient | null;
  computer: CloudComputer;
  parentVisible: boolean;
  transferOpen: boolean;
  transferMounted: boolean;
  onChanged?(): void;
}) {
  if (!client || computer.status === "deleted") return null;
  return (
    <View
      style={transferOpen ? undefined : styles.hidden}
      accessibilityElementsHidden={!transferOpen}
      importantForAccessibility={transferOpen ? "auto" : "no-hide-descendants"}
    >
      {transferMounted ? (
        <PanelVisibilityProvider visible={parentVisible && transferOpen}>
          <CloudTransferChooser computer={computer} client={client} onChanged={onChanged} />
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}

/** The card's whole always-visible control surface: one primary button and one More toggle. */
function CloudComputerActionBar({
  computer,
  size,
  wake,
  disabled,
  stopping,
  stopDisabled,
  moreOpen,
  onStart,
  onStop,
  onToggleMore,
}: {
  computer: CloudComputer;
  size: "md" | "sm";
  wake: CloudWakeState | null;
  disabled: boolean;
  stopping: boolean;
  stopDisabled: boolean;
  moreOpen: boolean;
  onStart(): void;
  onStop(): void;
  onToggleMore(): void;
}) {
  const waking = wake?.phase === "starting" || wake?.phase === "connecting";
  const primary = cloudPrimaryAction(computer, waking, stopping);
  return (
    <View style={styles.actions}>
      {primary ? (
        <Button
          size={size}
          variant={primary.kind === "start" ? "secondary" : "outline"}
          disabled={(primary.kind === "stop" ? stopDisabled : disabled) || primary.kind === "wait"}
          loading={primary.kind === "wait" || waking || stopping}
          onPress={primary.kind === "start" ? onStart : onStop}
          testID={
            primary.kind === "stop"
              ? `cloud-stop-${computer.id}`
              : `cloud-start-and-connect-${computer.id}`
          }
        >
          {primary.label}
        </Button>
      ) : null}
      {hasMoreActions(computer) ? (
        <Button
          size={size}
          variant="ghost"
          onPress={onToggleMore}
          testID={`cloud-more-${computer.id}`}
        >
          {moreOpen ? "Less" : "More"}
        </Button>
      ) : null}
    </View>
  );
}

/**
 * Everything that is not Start or Stop. Nothing here was removed from the product; it moved
 * behind one disclosure so the card leads with a single action.
 */
function CloudMoreActions({
  computer,
  model,
  state,
  client,
  size,
  disabled,
  connecting,
  transferOpen,
  onConnect,
  onCheck,
  onRemove,
  onPurge,
  onToggleTransfer,
  onChanged,
}: {
  computer: CloudComputer;
  model: CloudComputersModel;
  state: CloudComputersState;
  client: CloudWorkspacesClient | null;
  size: "md" | "sm";
  disabled: boolean;
  connecting: boolean;
  transferOpen: boolean;
  onConnect(): void;
  onCheck(): void;
  onRemove(): void;
  onPurge(): void;
  onToggleTransfer(): void;
  onChanged(): void;
}) {
  const busy = !!state.busy;
  const deleteDisabled = disabled || state.deleteLocked;
  const needsCheck = ["unknown", "failed", "creating", "starting", "stopping", "deleting"].includes(
    computer.status,
  );
  return (
    <View style={styles.more} testID={`cloud-more-actions-${computer.id}`}>
      <View style={styles.actions}>
        <CloudConnectionAction
          computer={computer}
          size={size}
          disabled={disabled}
          connecting={connecting}
          onConnect={onConnect}
        />
        {state.autoCheck.phase === "exhausted" ? (
          <Button size={size} variant="outline" disabled={busy} onPress={model.retryAutoCheck}>
            Retry
          </Button>
        ) : null}
        {needsCheck ? (
          <Button size={size} variant="outline" disabled={disabled} onPress={onCheck}>
            Check computer
          </Button>
        ) : null}
        {computer.status !== "deleted" ? (
          <>
            <CloudResizeButtons
              computer={computer}
              model={model}
              state={state}
              size={size}
              busy={busy}
            />
            <CloudSaveEnvironmentButton computer={computer} model={model} size={size} busy={busy} />
            <Button size={size} variant="ghost" disabled={busy} onPress={onToggleTransfer}>
              {transferOpen ? "Close transfer" : "Transfer work"}
            </Button>
          </>
        ) : null}
        {["stopped", "failed", "unknown"].includes(computer.status) ? (
          <>
            <Button size={size} variant="outline" disabled={deleteDisabled} onPress={onRemove}>
              Delete computer
            </Button>
            <Button size={size} variant="outline" disabled={deleteDisabled} onPress={onPurge}>
              Delete computer and storage
            </Button>
          </>
        ) : null}
        {computer.status === "deleted" && computer.storageGiB > 0 ? (
          <Button size={size} variant="outline" disabled={deleteDisabled} onPress={onPurge}>
            Delete retained storage
          </Button>
        ) : null}
      </View>
      <View style={styles.details}>
        <Text style={settingsStyles.rowHint}>
          {computer.projectId} · {computer.storageGiB} GiB storage
        </Text>
        <Text style={settingsStyles.rowHint}>
          {computer.activeTasks === null
            ? "Active task status unavailable"
            : `${computer.activeTasks} active task${computer.activeTasks === 1 ? "" : "s"}`}
        </Text>
        <Text style={settingsStyles.rowHint}>{cloudCheckpointHint(computer)}</Text>
        {computer.diagnosticCode ? (
          <Text style={settingsStyles.diagnosticCode}>{computer.diagnosticCode}</Text>
        ) : null}
      </View>
      <CloudRestoreSection client={client} computer={computer} onChanged={onChanged} />
    </View>
  );
}

function CloudConnectionAction({
  computer,
  size,
  disabled,
  connecting,
  onConnect,
}: {
  computer: CloudComputer;
  size: "md" | "sm";
  disabled: boolean;
  connecting: boolean;
  onConnect(): void;
}) {
  if (computer.status !== "running") return null;
  if (!computer.connectionReady)
    return <Text style={settingsStyles.rowHint}>Connection is not ready</Text>;
  return (
    <Button size={size} variant="outline" disabled={disabled} onPress={onConnect}>
      {connecting ? "Connecting..." : "Connect"}
    </Button>
  );
}

function CloudWakeStatus({
  wake,
  size,
  disabled,
  onRetry,
}: {
  wake: CloudWakeState;
  size: "md" | "sm";
  disabled: boolean;
  onRetry(): void;
}) {
  if (wake.phase === "starting" || wake.phase === "connecting") {
    return (
      <View style={styles.wake} testID="cloud-wake-status">
        <Text style={settingsStyles.rowHint}>
          {wake.phase === "starting"
            ? "Starting your cloud computer..."
            : "Cloud computer is ready. Connecting..."}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {wake.phase === "starting"
            ? "This can take a couple of minutes. Amble connects automatically when it is ready."
            : "The existing connection and permission checks still apply."}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.wake} testID="cloud-wake-error">
      <Text style={settingsStyles.rowHint}>
        {wake.phase === "timeout"
          ? "The cloud computer is still starting after several minutes. Amble keeps checking; try again if it stays off."
          : cloudWakeFailureMessage(wake.error)}
      </Text>
      <View style={styles.actions}>
        <Button size={size} variant="outline" disabled={disabled} onPress={onRetry}>
          Try again
        </Button>
      </View>
    </View>
  );
}

function CloudUsage({ state, model }: { state: CloudComputersState; model: CloudComputersModel }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const usage = state.data!.usage;
  const cents = cloudBudgetCents(state.budgetText);
  const save = useCallback(async () => {
    if (cents === null) return;
    await model.withReview(async () => {
      if (
        await confirmDialog({
          title: "Set cloud spending limit?",
          message: `Account monthly limit: ${formatCloudMoney(cents)}. Persistent storage can remain billable when computers stop. This limit applies to cloud development; model providers and published apps keep their own budgets.`,
          confirmLabel: "Save spending limit",
          cancelLabel: "Keep editing",
        })
      )
        await model.saveBudget();
    });
  }, [cents, model]);
  return (
    <SettingsSection title="Usage and limits">
      <SettingsPlainRows>
        <SettingsCollapsibleRow label="Usage and spending">
          <SettingsRow
            label="Allowance window"
            hint={`${new Date(usage.periodStart).toLocaleDateString()} – ${new Date(usage.periodEnd).toLocaleDateString()}`}
          />
          <SettingsRow
            label="Estimated cloud cost (billing month)"
            hint={
              usage.estimatedCostCents === null
                ? "Cost reporting unavailable"
                : `${formatCloudMoney(usage.estimatedCostCents)} used · ${formatCloudMoney(usage.reservedCents)} reserved`
            }
          />
          <SettingsRow
            label="Compute and storage"
            hint={`${(usage.computeSeconds / 3600).toFixed(2)} running hours · ${(usage.storageBytes / 1024 ** 3).toFixed(2)} GiB stored · Updated ${new Date(usage.asOf).toLocaleString()}`}
          />
          <SettingsRow
            label="Monthly spending limit"
            layout="stacked"
            hint={
              usage.budgetCents === null
                ? "No spending limit reported"
                : `Current limit: ${formatCloudMoney(usage.budgetCents)}`
            }
          >
            <View style={styles.budget}>
              <Field
                label="Monthly cloud limit (USD)"
                error={
                  state.budgetEdited && cents === null
                    ? "Enter a nonnegative amount with up to two decimal places"
                    : undefined
                }
              >
                <FormTextInput
                  size={size}
                  initialValue={state.budgetText}
                  onChangeText={model.editBudget}
                  editable={!state.busy && !state.unknown}
                  accessibilityLabel="Monthly cloud limit (USD)"
                  testID="cloud-budget"
                  autoCapitalize="none"
                  keyboardType="decimal-pad"
                />
              </Field>
              <Button
                size={size}
                variant="outline"
                disabled={
                  !!state.busy || !!state.unknown || cents === null || state.phase !== "ready"
                }
                onPress={save}
              >
                Review spending limit
              </Button>
            </View>
          </SettingsRow>
          <SettingsRow label={t("ambleCloud.botsLabel")} hint={t("ambleCloud.botsHint")} />
        </SettingsCollapsibleRow>
      </SettingsPlainRows>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  wake: { width: "100%", alignItems: "flex-start", gap: theme.spacing[1] },
  more: { width: "100%", alignItems: "flex-start", gap: theme.spacing[2] },
  details: { alignItems: "flex-start", gap: theme.spacing[1], paddingTop: theme.spacing[2] },
  budget: { width: "100%", gap: theme.spacing[3] },
}));
