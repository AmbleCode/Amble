import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash";
import { useCallback, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Alert, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { RemoteDesktopStreamApp } from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  StreamAppIcon,
  StreamAppProjectScopeLine,
  useStreamAppProjects,
  useStreamAppSources,
} from "@/features/remote-desktop/remote-app/catalog";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { HostAppPickerSheet } from "@/features/remote-desktop/host-apps";
import {
  ProjectLaunchFields,
  launchPreset,
  openLaunchDraft,
  parseLaunchDraft,
} from "@/features/app-development/project-tools/settings/index";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import type { Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  REMOTE_DESKTOP_STREAM_APP_KIND_LABELS,
  REMOTE_DESKTOP_STREAM_APP_KINDS,
  createRemoteDesktopPatch,
  createRemoteDesktopStreamAppId,
  getRemoteDesktopSectionState,
  hasRemoteDesktopStreamAppErrors,
  isRemoteDesktopStreamAppKind,
  validateRemoteDesktopStreamApp,
  type RemoteDesktopStreamAppKind,
} from "./remote-desktop-config";

import { StreamAppProjectsField, type StreamAppProjectOption } from "./stream-app-projects";

const ThemedPlus = withUnistyles(Plus);
const ThemedTrash2 = withUnistyles(Trash2);

const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const destructiveIconMapping = (theme: Theme) => ({ color: theme.colors.destructive });

const addRemoteDesktopIcon = <ThemedPlus size={ICON_SIZE.sm} uniProps={mutedIconMapping} />;
const removeRemoteDesktopIcon = (
  <ThemedTrash2 size={ICON_SIZE.sm} uniProps={destructiveIconMapping} />
);

// The outgoing queue code means this connection was reset, not that the app list
// was rejected. Keep the code for support, but say what happened and what to do.
function saveErrorMessage(error: unknown, t: TFunction): string {
  const message = error instanceof Error ? error.message : String(error);
  return message === "OWNER_BUFFER_LIMIT"
    ? t("settings.host.remoteDesktop.errors.connectionBusy", { code: message })
    : message;
}

export function RemoteDesktopSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "streamRemoteApp");
  const nativeSupported = useHostFeature(serverId, "streamWholeDesktop");
  const { config, patchConfig } = useDaemonConfig(serverId);
  const state = getRemoteDesktopSectionState({ isConnected, supported, config });
  const { sources } = useStreamAppSources(
    serverId,
    state.isVisible && !state.isLoading && state.streamApps.length > 0,
    JSON.stringify(state.streamApps),
  );

  const handleAppsChange = useCallback(
    async (streamApps: RemoteDesktopStreamApp[]) => {
      await patchConfig(createRemoteDesktopPatch({ streamApps })).catch((error) => {
        console.error("[RemoteDesktop] Failed to update stream apps", error);
        Alert.alert(t("settings.host.remoteDesktop.errors.saveTitle"), saveErrorMessage(error, t));
        throw error;
      });
    },
    [patchConfig, t],
  );

  // A native-only host has whole-desktop controls above this section but cannot
  // configure saved per-app streams. Avoid claiming desktop capture is missing.
  if (!supported && nativeSupported) return null;

  if (!state.isVisible) {
    return (
      <View style={[settingsStyles.card, styles.emptyCard]} testID="remote-desktop-unavailable">
        <Text style={styles.emptyText}>
          {!isConnected
            ? t("settings.host.remoteDesktop.unavailableOffline")
            : t("settings.host.remoteDesktop.unavailableNotInstalled")}
        </Text>
      </View>
    );
  }

  if (state.isLoading) {
    return (
      <View style={[settingsStyles.card, styles.emptyCard]} testID="remote-desktop-loading">
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  }

  return (
    <View>
      <StreamAppsSection
        key={serverId}
        serverId={serverId}
        streamApps={state.streamApps}
        sources={sources}
        onChange={handleAppsChange}
      />
    </View>
  );
}

function StreamAppsSection({
  serverId,
  streamApps,
  sources,
  onChange,
}: {
  serverId: string;
  streamApps: RemoteDesktopStreamApp[];
  sources: StreamSource[] | null;
  onChange: (streamApps: RemoteDesktopStreamApp[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const projects = useStreamAppProjects(serverId);
  const [sheetKey, setSheetKey] = useState<string | null>(null);

  const handleAddOpen = useCallback(() => setSheetKey("create"), []);

  const addButton = useMemo(
    () => (
      <Button
        variant="ghost"
        size="sm"
        leftIcon={addRemoteDesktopIcon}
        onPress={handleAddOpen}
        accessibilityLabel={t("settings.host.remoteDesktop.apps.addTitle")}
        testID="remote-desktop-app-add-button"
      />
    ),
    [handleAddOpen, t],
  );

  const handleCloseSheet = useCallback(() => setSheetKey(null), []);

  const handleSaveSheet = useCallback(
    async (entry: RemoteDesktopStreamApp) => {
      const editingId = sheetKey !== null && sheetKey !== "create" ? sheetKey : null;
      if (editingId) {
        await onChange(streamApps.map((app) => (app.id === editingId ? entry : app)));
      } else {
        await onChange([...streamApps, entry]);
      }
      setSheetKey(null);
    },
    [onChange, sheetKey, streamApps],
  );

  const handleEdit = useCallback((id: string) => {
    setSheetKey(id);
  }, []);

  const handleRemove = useCallback(
    (app: RemoteDesktopStreamApp) => {
      void confirmDialog({
        title: t("settings.host.remoteDesktop.apps.removeTitle"),
        message: t("settings.host.remoteDesktop.apps.removeMessage", {
          name: app.displayLabel?.trim() || app.targetRef,
        }),
        confirmLabel: t("settings.host.remoteDesktop.apps.removeConfirm"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      })
        .then((confirmed) => {
          if (!confirmed) return;
          return onChange(streamApps.filter((entry) => entry.id !== app.id));
        })
        .catch(() => {
          /* The host update already reports its failure. */
        });
    },
    [onChange, streamApps, t],
  );

  const editingApp =
    sheetKey !== null && sheetKey !== "create"
      ? (streamApps.find((app) => app.id === sheetKey) ?? null)
      : null;

  return (
    <>
      <View style={settingsStyles.section} testID="remote-desktop-apps-section">
        <View style={settingsStyles.card} testID="remote-desktop-apps-card">
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowTitle}>
              {t("settings.host.remoteDesktop.apps.title")}
            </Text>
            {addButton}
          </View>
          {streamApps.length > 0 ? (
            streamApps.map((app, index) => (
              <StreamAppRow
                key={app.id}
                app={app}
                projects={projects}
                iconPngDataUrl={
                  sources?.find((source) => source.sourceId === app.id)?.iconPngDataUrl
                }
                showBorder={index >= 0}
                onEdit={handleEdit}
                onRemove={handleRemove}
              />
            ))
          ) : (
            <View style={[styles.emptyCard, settingsStyles.rowBorder]}>
              <Text style={styles.emptyText}>{t("settings.host.remoteDesktop.apps.empty")}</Text>
            </View>
          )}
        </View>
      </View>
      {sheetKey !== null ? (
        <StreamAppSheet
          key={`${serverId}:${sheetKey}`}
          serverId={serverId}
          editing={editingApp}
          projects={projects}
          onClose={handleCloseSheet}
          onSave={handleSaveSheet}
        />
      ) : null}
    </>
  );
}

function StreamAppRow({
  app,
  projects,
  iconPngDataUrl,
  showBorder,
  onEdit,
  onRemove,
}: {
  app: RemoteDesktopStreamApp;
  projects: StreamAppProjectOption[];
  iconPngDataUrl?: string;
  showBorder: boolean;
  onEdit: (id: string) => void;
  onRemove: (app: RemoteDesktopStreamApp) => void;
}) {
  const { t } = useTranslation();
  const handleEdit = useCallback(() => onEdit(app.id), [onEdit, app.id]);
  const handleRemove = useCallback(() => onRemove(app), [onRemove, app]);
  const rowStyle = useMemo(
    () => [settingsStyles.row, showBorder && settingsStyles.rowBorder],
    [showBorder],
  );
  const kindLabel = isRemoteDesktopStreamAppKind(app.kind)
    ? REMOTE_DESKTOP_STREAM_APP_KIND_LABELS[app.kind]
    : app.kind;
  const title = app.displayLabel?.trim() || app.targetRef;
  const iconSource = useMemo(
    () => ({ kind: app.kind, title, iconPngDataUrl }),
    [app.kind, title, iconPngDataUrl],
  );

  return (
    <View style={rowStyle} testID={`remote-desktop-app-row-${app.id}`}>
      <View style={styles.appIcon}>
        <StreamAppIcon source={iconSource} />
      </View>
      <View style={[settingsStyles.rowContent, styles.appRowContent]}>
        <Text style={settingsStyles.rowTitle} numberOfLines={2} ellipsizeMode="tail">
          {title}
        </Text>
        <Text style={settingsStyles.rowHint} numberOfLines={1} ellipsizeMode="middle">
          {`${kindLabel} · ${app.targetRef}`}
        </Text>
        <View style={styles.appScope}>
          <StreamAppProjectScopeLine
            projectIds={app.projectIds}
            projects={projects}
            testID={`remote-desktop-app-projects-${app.id}`}
          />
        </View>
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={handleEdit}
        testID={`remote-desktop-app-edit-${app.id}`}
      >
        {t("settings.host.remoteDesktop.apps.edit")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={removeRemoteDesktopIcon}
        textStyle={styles.removeText}
        onPress={handleRemove}
        accessibilityLabel={t("settings.host.remoteDesktop.apps.removeTitle")}
        testID={`remote-desktop-app-remove-${app.id}`}
      />
    </View>
  );
}

function StreamAppSheet({
  serverId,
  editing,
  projects,
  onClose,
  onSave,
}: {
  serverId: string;
  editing: RemoteDesktopStreamApp | null;
  projects: StreamAppProjectOption[];
  onClose: () => void;
  onSave: (entry: RemoteDesktopStreamApp) => Promise<void>;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const canBrowseApps = useHostFeature(serverId, "hostApps");
  const [kind, setKind] = useState<RemoteDesktopStreamAppKind>(
    editing && isRemoteDesktopStreamAppKind(editing.kind) ? editing.kind : "unity-project",
  );
  const [targetRef, setTargetRef] = useState(editing?.targetRef ?? "");
  const [displayLabel, setDisplayLabel] = useState(editing?.displayLabel ?? "");
  const [projectIds, setProjectIds] = useState<string[] | undefined>(editing?.projectIds);
  const [launchDraft, setLaunchDraft] = useState(() => openLaunchDraft(editing));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const targetInputRef = useRef<EditingTextInputHandle>(null);
  const labelInputRef = useRef<EditingTextInputHandle>(null);

  const errors = validateRemoteDesktopStreamApp({ kind, targetRef, displayLabel });
  const showErrors = submitted && hasRemoteDesktopStreamAppErrors(errors);

  const handleOpenPicker = useCallback(() => setPickerOpen(true), []);
  const handleClosePicker = useCallback(() => setPickerOpen(false), []);
  // A picked app is the identity the capture matcher compares against window
  // titles, so it fills the target and names the label unless one was typed.
  // The inputs are uncontrolled, so the visible text is replaced through them.
  const handlePickApp = useCallback(
    (app: HostApp) => {
      targetInputRef.current?.replaceText(app.target);
      setTargetRef(app.target);
      if (displayLabel.trim().length === 0) {
        labelInputRef.current?.replaceText(app.name);
        setDisplayLabel(app.name);
      }
      setPickerOpen(false);
    },
    [displayLabel],
  );

  const browseButton = useMemo(
    () => (
      <Button
        variant="ghost"
        size="sm"
        onPress={handleOpenPicker}
        disabled={saving}
        testID="remote-desktop-app-browse"
      >
        {t("settings.host.remoteDesktop.apps.browseAction")}
      </Button>
    ),
    [handleOpenPicker, t, saving],
  );

  const header = useMemo<SheetHeader>(
    () => ({
      title: editing
        ? t("settings.host.remoteDesktop.apps.editTitle")
        : t("settings.host.remoteDesktop.apps.addTitle"),
    }),
    [editing, t],
  );

  const handleClose = useCallback(() => {
    if (!saving) onClose();
  }, [saving, onClose]);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSubmitted(true);
    const nextErrors = validateRemoteDesktopStreamApp({ kind, targetRef, displayLabel });
    const { error: launchError, ...launchProfile } = parseLaunchDraft(launchDraft);
    if (
      hasRemoteDesktopStreamAppErrors(nextErrors) ||
      launchError ||
      projectIds?.length === 0 ||
      (projectIds?.length ?? 0) > 100
    )
      return;
    const {
      displayLabel: _label,
      projectIds: _projects,
      projectTool: _tool,
      projectLaunch: _launch,
      ...retained
    } = editing ?? {};
    setSaving(true);
    try {
      await onSave({
        ...retained,
        ...(projectIds ? { projectIds } : {}),
        ...launchProfile,
        id: editing?.id ?? createRemoteDesktopStreamAppId(),
        kind: launchProfile.projectLaunch && kind === "unity-project" ? "file" : kind,
        targetRef: targetRef.trim(),
        ...(displayLabel.trim().length > 0 ? { displayLabel: displayLabel.trim() } : {}),
      });
    } catch {
      // Keep the entire draft open; the host update reports the error.
    } finally {
      setSaving(false);
    }
  }, [displayLabel, editing, kind, onSave, targetRef, projectIds, launchDraft, saving]);

  const chooseLaunchPreset = useCallback((preset: string) => {
    setLaunchDraft(launchPreset(preset));
    if (preset !== "none" && preset !== "soma") setKind("file");
  }, []);

  const targetHint =
    kind === "unity-project"
      ? t("settings.host.remoteDesktop.apps.targetHintUnity")
      : t("settings.host.remoteDesktop.apps.targetHintFile");

  return (
    <>
      <AdaptiveModalSheet
        header={header}
        visible
        onClose={handleClose}
        testID="remote-desktop-app-sheet"
        desktopMaxWidth={560}
      >
        <View style={styles.sheetContent}>
          <Field
            label={t("settings.host.remoteDesktop.apps.kindLabel")}
            error={showErrors ? errors.kind : null}
          >
            <SegmentedControl<RemoteDesktopStreamAppKind>
              size="sm"
              value={kind}
              onValueChange={setKind}
              options={REMOTE_DESKTOP_STREAM_APP_KINDS.map((value) => ({
                value,
                disabled: saving,
                label: REMOTE_DESKTOP_STREAM_APP_KIND_LABELS[value],
              }))}
              testID="remote-desktop-app-kind"
            />
          </Field>
          <Field
            label={t("settings.host.remoteDesktop.apps.targetLabel")}
            hint={targetHint}
            error={showErrors ? errors.targetRef : null}
            trailing={canBrowseApps ? browseButton : undefined}
            testID="remote-desktop-app-target-field"
          >
            <FormTextInput
              ref={targetInputRef}
              editable={!saving}
              size={isCompact ? "md" : "sm"}
              initialValue={targetRef}
              onChangeText={setTargetRef}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel={t("settings.host.remoteDesktop.apps.targetLabel")}
              testID="remote-desktop-app-target-input"
            />
          </Field>
          <Field
            label={t("settings.host.remoteDesktop.apps.labelLabel")}
            error={showErrors ? errors.displayLabel : null}
            testID="remote-desktop-app-label-field"
          >
            <FormTextInput
              ref={labelInputRef}
              editable={!saving}
              size={isCompact ? "md" : "sm"}
              initialValue={displayLabel}
              onChangeText={setDisplayLabel}
              accessibilityLabel={t("settings.host.remoteDesktop.apps.labelLabel")}
              testID="remote-desktop-app-label-input"
            />
          </Field>
          <ProjectLaunchFields
            draft={launchDraft}
            setDraft={setLaunchDraft}
            onPreset={chooseLaunchPreset}
            disabled={saving}
            submitted={submitted}
          />
          <StreamAppProjectsField
            options={projects}
            value={projectIds}
            onChange={setProjectIds}
            disabled={saving}
          />
          <View style={styles.sheetActions}>
            <Button variant="ghost" size="sm" onPress={onClose} disabled={saving}>
              {t("common.actions.cancel")}
            </Button>
            <Button
              variant="default"
              size="sm"
              onPress={handleSave}
              disabled={saving}
              loading={saving}
              testID="remote-desktop-app-save"
            >
              {t("settings.host.remoteDesktop.apps.save")}
            </Button>
          </View>
        </View>
      </AdaptiveModalSheet>
      {pickerOpen ? (
        <HostAppPickerSheet
          serverId={serverId}
          onClose={handleClosePicker}
          onSelect={handlePickApp}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  appIcon: { marginRight: theme.spacing[3] },
  appRowContent: { minWidth: 0 },
  appScope: { marginTop: theme.spacing[1] },
  emptyCard: {
    padding: theme.spacing[4],
    alignItems: "center",
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
  removeText: {
    color: theme.colors.destructive,
  },
  sheetContent: {
    gap: theme.spacing[4],
  },
  sheetActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
