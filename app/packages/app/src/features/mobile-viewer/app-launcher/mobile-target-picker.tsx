import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { ChevronDown } from "lucide-react-native";
import { EditingTextInput } from "@/components/ui/text-input";
import { StyleSheet } from "react-native-unistyles";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useWorkspace } from "@/stores/session-store-hooks";
import { ProjectPreviewChoice } from "./project-preview-choice";
import { useWorkspaceViewActions } from "@/features/navigation/product-navigation";
import {
  useAppTargetPreferences,
  useAppTargetPreferencesReady,
  type AppTargetPreference,
} from "./default-targets";
import {
  phonePreviewV1Unavailable,
  PHONE_PROJECT_PREVIEW_V1_MESSAGE,
} from "@/features/mobile-viewer/client-preview";
import {
  isSpecificAppStreamAvailable,
  REMOTE_APP_IOS_V1_MESSAGE,
  StreamAppIcon,
} from "@/features/remote-desktop/remote-app";

const pickerHeader = { title: "Open app or desktop" };

/** One reason at a time, in the order the person can fix it. */
function nativePreviewUnavailableHint(input: {
  connected: boolean;
  supported: boolean;
  hasProject: boolean;
}): string | null {
  if (!input.connected) return "Connect to this computer to open a simulator.";
  if (!input.supported) return "Update Amble on this computer to open a simulator.";
  if (!input.hasProject) return "Select a project to open its simulator.";
  return null;
}

function savedAppsStatus(
  connected: boolean,
  supported: boolean,
  failed: boolean,
  sources: StreamSource[] | null,
): string | null {
  if (!connected) return "Connect to this computer to see its saved apps.";
  if (!supported) return "This computer cannot share saved apps with this client yet.";
  if (failed) return "Saved apps could not be checked. Retry by reopening this menu.";
  if (sources === null) return "Checking saved apps…";
  if (sources.length === 0) return "No Quick Access apps are saved on this computer.";
  return null;
}

/* oxlint-disable complexity -- Existing target and host gates remain independent. */
export function MobileAppTargetPicker({
  serverId,
  workspaceId = null,
  compact = false,
  hideTrigger = false,
  visible: controlledVisible,
  onVisibleChange,
}: {
  serverId: string | null;
  workspaceId?: string | null;
  compact?: boolean;
  /** Another control opens the sheet, so no trigger button is drawn. */
  hideTrigger?: boolean;
  /** Set with `onVisibleChange` when the sheet's visibility is owned elsewhere. */
  visible?: boolean;
  onVisibleChange?(visible: boolean): void;
}) {
  const id = serverId ?? "";
  const client = useHostRuntimeClient(id);
  const connected = useHostRuntimeIsConnected(id);
  const appSupported = useHostFeature(id, "streamRemoteApp");
  const specificAppAvailable = isSpecificAppStreamAvailable(Platform.OS);
  const desktopSupported = useHostFeature(id, "streamWholeDesktop");
  const nativePreviewSupported = useHostFeature(id, "nativePreviewTabs");
  const workspace = useWorkspace(id, workspaceId ?? "");
  const ready = useAppTargetPreferencesReady();
  const selection = useAppTargetPreferences((state) => state.byHost[id]);
  const select = useAppTargetPreferences((state) => state.select);
  const [ownVisible, setOwnVisible] = useState(false);
  const visible = controlledVisible ?? ownVisible;
  const setVisible = useCallback(
    (next: boolean) => {
      setOwnVisible(next);
      onVisibleChange?.(next);
    },
    [onVisibleChange],
  );
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<StreamSource[] | null>(null);
  const [failed, setFailed] = useState(false);
  const lastHost = useRef(id);
  const lastRequest = useRef("");
  const currentSources = lastHost.current === id ? sources : null;
  const currentFailed = lastHost.current === id && failed;
  const currentQuery = lastHost.current === id ? query : "";
  useEffect(() => {
    if (lastHost.current !== id) {
      lastHost.current = id;
      setSources(null);
      setQuery("");
      setFailed(false);
    }
    const shouldFetch = visible || selection?.kind === "host-app";
    if (!shouldFetch || !connected || !client || !appSupported || !specificAppAvailable) {
      lastRequest.current = "";
      return;
    }
    const key = `${id}:${visible ? "menu" : "label"}`;
    if (lastRequest.current === key) return;
    lastRequest.current = key;
    setSources(null);
    setQuery("");
    setFailed(false);
    let disposed = false;
    void client
      .listStreamApps()
      .then((response) => {
        if (!disposed) setSources(response.sources);
        return undefined;
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
    };
  }, [visible, selection?.kind, client, connected, appSupported, specificAppAvailable, id]);
  const chosen: AppTargetPreference = selection ?? { kind: "project-preview" };
  const projectPreviewUnavailable = phonePreviewV1Unavailable(Platform.OS, "project");
  const hasProject = Boolean(workspace?.projectId);
  const nativePreviewAvailable = connected && nativePreviewSupported && hasProject;
  const nativePreviewHint = nativePreviewUnavailableHint({
    connected,
    supported: nativePreviewSupported,
    hasProject,
  });
  const selectedSource =
    chosen.kind === "host-app"
      ? currentSources?.find((source) => source.sourceId === chosen.sourceId)
      : null;
  let label = "Project app preview";
  if (projectPreviewUnavailable) label = "Project preview unavailable";
  if (chosen.kind === "native-preview")
    label = nativePreviewAvailable ? "Native preview" : "Native preview unavailable";
  if (chosen.kind === "desktop") label = "Whole desktop";
  if (chosen.kind === "host-app") label = selectedSource?.title ?? "Saved Quick Access app";
  if (chosen.kind === "host-app" && !specificAppAvailable) label = "Individual app unavailable";
  const options = useMemo(
    () =>
      currentSources?.filter((source) => {
        const needle = currentQuery.trim().toLocaleLowerCase();
        return (
          !needle ||
          [source.title, source.detail ?? ""].some((value) =>
            value.toLocaleLowerCase().includes(needle),
          )
        );
      }) ?? [],
    [currentQuery, currentSources],
  );
  const open = useCallback(() => setVisible(true), [setVisible]);
  const close = useCallback(() => setVisible(false), [setVisible]);
  const choose = useCallback(
    (target: AppTargetPreference) => {
      if (!serverId) return;
      if (target.kind === "host-app" && !specificAppAvailable) return;
      if (target.kind === "native-preview" && !nativePreviewAvailable) return;
      select(serverId, target);
      setVisible(false);
      // The menus have one "Open app or desktop" row, so choosing here is also opening.
      useWorkspaceViewActions.getState().requestOpen(target);
    },
    [select, serverId, specificAppAvailable, nativePreviewAvailable, setVisible],
  );
  const chooseProject = useCallback(() => choose({ kind: "project-preview" }), [choose]);
  const chooseNative = useCallback(() => choose({ kind: "native-preview" }), [choose]);
  const chooseDesktop = useCallback(() => choose({ kind: "desktop" }), [choose]);
  const status = specificAppAvailable
    ? savedAppsStatus(connected, appSupported, currentFailed, currentSources)
    : REMOTE_APP_IOS_V1_MESSAGE;
  return (
    <>
      {hideTrigger ? null : (
        <Button
          size="sm"
          variant="ghost"
          onPress={open}
          disabled={!serverId || !ready}
          testID="mobile-app-target-picker"
          accessibilityLabel={compact ? "Choose what App opens" : undefined}
          accessibilityHint={
            compact ? `Current destination: ${label}. Opens destination choices` : undefined
          }
          leftIcon={compact ? ChevronDown : undefined}
          style={compact ? styles.compactTrigger : undefined}
        >
          {compact ? null : `App opens: ${label}`}
        </Button>
      )}
      <AdaptiveModalSheet
        visible={visible}
        onClose={close}
        header={pickerHeader}
        testID="mobile-app-target-sheet"
      >
        <View style={styles.content}>
          <Text style={styles.note}>
            Choose what to open from this computer. It opens as soon as you pick it.
          </Text>
          <ProjectPreviewChoice
            key={`${id}:${workspaceId ?? ""}`}
            serverId={id}
            workspaceId={workspaceId}
            connected={connected}
            selected={chosen.kind === "project-preview"}
            unavailableMessage={
              projectPreviewUnavailable ? PHONE_PROJECT_PREVIEW_V1_MESSAGE : undefined
            }
            onChoose={chooseProject}
          />
          <TargetChoice
            label="Native preview"
            detail={nativePreviewHint ?? "Run the app in a simulator on this computer"}
            onPress={chooseNative}
            disabled={!nativePreviewAvailable}
          />
          {desktopSupported && (
            <TargetChoice
              label="Whole desktop"
              detail="View and control a screen of this computer"
              onPress={chooseDesktop}
            />
          )}
          <Text style={styles.title}>Quick Access apps</Text>
          {status && <Text style={styles.note}>{status}</Text>}
          {!status && (
            <>
              <EditingTextInput
                key={id}
                accessibilityLabel="Search Quick Access apps"
                placeholder="Search Quick Access apps"
                onChangeText={setQuery}
                style={styles.search}
              />
              <ScrollView style={styles.list} nestedScrollEnabled>
                {options.length ? (
                  options.map((source) => (
                    <SavedChoice key={source.sourceId} source={source} choose={choose} />
                  ))
                ) : (
                  <Text style={styles.note}>No Quick Access apps match this search.</Text>
                )}
              </ScrollView>
            </>
          )}
        </View>
      </AdaptiveModalSheet>
    </>
  );
}

function SavedChoice({
  source,
  choose,
}: {
  source: StreamSource;
  choose(target: AppTargetPreference): void;
}) {
  const open = useCallback(
    () => choose({ kind: "host-app", sourceId: source.sourceId }),
    [choose, source.sourceId],
  );
  return (
    <TargetChoice
      label={source.title}
      detail={source.detail || "Saved app"}
      iconSource={source}
      onPress={open}
    />
  );
}

function TargetChoice({
  label,
  detail,
  iconSource,
  onPress,
  disabled = false,
}: {
  label: string;
  detail: string;
  iconSource?: StreamSource;
  onPress(): void;
  disabled?: boolean;
}) {
  const accessibilityState = useMemo(() => ({ disabled: !!disabled }), [disabled]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Choose ${label}`}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={accessibilityState}
      style={styles.choice}
    >
      {iconSource && <StreamAppIcon source={iconSource} />}
      <View style={styles.choiceContent}>
        <Text style={styles.title} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.note} numberOfLines={1}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  compactTrigger: { width: 44, height: 44, minHeight: 44, paddingHorizontal: 0 },
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  choice: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  choiceContent: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  list: { maxHeight: 280, minHeight: 0 },
  search: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
    color: theme.colors.foreground,
  },
}));
