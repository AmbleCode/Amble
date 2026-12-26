/**
 * The Simulators panel: the device list and one device's settings, shown beside the preview, in a
 * sheet on phones and narrow panes, or on its own when a settings link opens it.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView as NativeScrollView,
} from "react-native";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Laptop from "lucide-react-native/icons/laptop";
import TabletSmartphone from "lucide-react-native/icons/tablet-smartphone";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  AdaptiveModalSheet,
  FULL_SHEET_SNAP_POINTS,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAppVisible } from "@/hooks/use-app-visible";
import { useHosts } from "@/runtime/host-runtime";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { DeviceList } from "./device-list";
import { DeviceSettings } from "./device-settings";
import { useSimulators, type SimulatorsController } from "./use-simulators";

const HostIcon = withUnistyles(Laptop, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

function useSimulatorsActive(open: boolean): boolean {
  const panelActive = useRetainedPanelActive();
  const appVisible = useAppVisible();
  return open && panelActive && appVisible;
}

/** A scroll area that comes back where it was left. */
function KeptScroll({
  hidden,
  offset,
  children,
}: {
  hidden: boolean;
  offset: { current: number };
  children: ReactNode;
}) {
  const ref = useRef<NativeScrollView>(null);
  useLayoutEffect(() => {
    if (!hidden && offset.current) ref.current?.scrollTo({ y: offset.current, animated: false });
  }, [hidden, offset]);
  const remember = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!hidden) offset.current = event.nativeEvent.contentOffset.y;
    },
    [hidden, offset],
  );
  return (
    <ScrollView
      ref={ref}
      style={hidden ? styles.hidden : styles.fill}
      contentContainerStyle={styles.scrollContent}
      onScroll={remember}
      scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

function SimulatorsBody({
  controller,
  hostLabel,
  scrolls,
  heading,
  inlineBack,
  onClose,
}: {
  controller: SimulatorsController;
  hostLabel: string;
  /** Off where the surface around the panel already scrolls. */
  scrolls: boolean;
  /** Off where the page chrome already says Simulators. */
  heading: boolean;
  /** Off where a sheet header carries Back. */
  inlineBack: boolean;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? ("md" as const) : ("sm" as const);
  const { openDevice, closeDevice, saveDraft, change } = controller;
  const openId = openDevice?.id;
  const saveOpenDraft = useCallback(
    (patch: Parameters<SimulatorsController["saveDraft"]>[1]) => {
      if (openId) saveDraft(openId, patch);
    },
    [openId, saveDraft],
  );
  const changeOpen = useCallback(
    (setting: Parameters<SimulatorsController["change"]>[1]) => {
      if (openId) change(openId, setting);
    },
    [change, openId],
  );
  const info = <SettingsInfoTip title={t("simulators.title")} info={t("simulators.hint")} />;
  const list = (
    <>
      <View style={styles.heading}>
        {heading ? (
          <View style={styles.titleRow}>
            <Text accessibilityRole="header" style={styles.title}>
              {t("simulators.title")}
            </Text>
            {info}
            <View style={styles.spacer} />
            {onClose ? (
              <Button
                variant="ghost"
                size={size}
                leftIcon={X}
                accessibilityLabel={t("simulators.close")}
                onPress={onClose}
              />
            ) : null}
          </View>
        ) : null}
        <View style={styles.host}>
          <HostIcon size={ICON_SIZE.sm} />
          <Text style={styles.muted}>{hostLabel}</Text>
          {heading ? null : info}
        </View>
      </View>
      <DeviceList controller={controller} hostLabel={hostLabel} />
    </>
  );
  const device = openDevice ? (
    <View style={styles.devicePage}>
      {inlineBack ? (
        <View style={styles.back}>
          <Button variant="ghost" size={size} leftIcon={ChevronLeft} onPress={closeDevice}>
            {t("simulators.title")}
          </Button>
        </View>
      ) : null}
      <View style={styles.deviceHeading}>
        <Text accessibilityRole="header" style={styles.title}>
          {openDevice.name}
        </Text>
        <Text style={styles.muted}>{`${hostLabel} · ${openDevice.detail}`}</Text>
      </View>
      <DeviceSettings
        key={openDevice.id}
        device={openDevice}
        busy={controller.pending !== null || controller.status === "offline"}
        message={controller.messages[openDevice.id]}
        draft={controller.getDraft(openDevice.id)}
        onDraftChange={saveOpenDraft}
        onChange={changeOpen}
      />
    </View>
  ) : null;

  // The list stays mounted behind a device's settings so it returns exactly as it was.
  return (
    <View style={scrolls ? styles.fill : undefined} testID="host-simulators">
      {scrolls ? (
        <KeptScroll hidden={Boolean(openDevice)} offset={controller.scrollOffset}>
          {list}
        </KeptScroll>
      ) : (
        <View style={openDevice ? styles.hidden : undefined}>{list}</View>
      )}
      {scrolls && device ? (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {device}
        </ScrollView>
      ) : (
        device
      )}
    </View>
  );
}

/**
 * The panel inside the Native preview. It stays mounted once opened, so closing it keeps what was
 * typed, expanded and scrolled.
 */
export function SimulatorsDock({
  serverId,
  workspaceId,
  hostLabel,
  open,
  wide,
  onClose,
}: {
  serverId: string;
  workspaceId: string;
  hostLabel: string;
  open: boolean;
  /** Beside the preview where there is room, otherwise a sheet. */
  wide: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const active = useSimulatorsActive(open);
  const controller = useSimulators({ serverId, workspaceId, active });
  const { openDevice, closeDevice } = controller;
  const header = useMemo<SheetHeader>(
    () =>
      openDevice
        ? { title: t("simulators.title"), back: { onPress: closeDevice } }
        : { title: t("simulators.nativePreview"), back: { onPress: onClose } },
    [closeDevice, onClose, openDevice, t],
  );
  if (wide)
    return open ? (
      <View style={styles.column} testID="simulators-column">
        <SimulatorsBody
          controller={controller}
          hostLabel={hostLabel}
          scrolls
          heading
          inlineBack
          onClose={onClose}
        />
      </View>
    ) : null;
  return (
    <AdaptiveModalSheet
      header={header}
      visible={open}
      onClose={onClose}
      keepMounted
      showCloseButton={false}
      presentation="replace"
      scrollable={false}
      contentStyle={styles.sheetContent}
      desktopHeight="80%"
      snapPoints={FULL_SHEET_SNAP_POINTS}
      testID="simulators-sheet"
    >
      <SimulatorsBody
        controller={controller}
        hostLabel={hostLabel}
        scrolls
        heading
        inlineBack={false}
      />
    </AdaptiveModalSheet>
  );
}

/** The same panel on its own, for a computer's settings link and search. It starts nothing. */
export function HostSimulatorsPage({ serverId }: { serverId: string }) {
  return <HostSimulators key={serverId} serverId={serverId} />;
}

function HostSimulators({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostLabel =
    hosts.find((host) => host.serverId === serverId)?.label ?? t("simulators.thisComputer");
  const active = useSimulatorsActive(true);
  const controller = useSimulators({ serverId, active });
  return (
    <SimulatorsBody
      controller={controller}
      hostLabel={hostLabel}
      scrolls={false}
      heading={false}
      inlineBack
    />
  );
}

const EXPANDED = { expanded: true } as const;
const COLLAPSED = { expanded: false } as const;

/** Opens and closes the panel; `open` reads as selected and expanded. */
export function SimulatorsButton({
  open,
  onPress,
  iconOnly,
  ref,
}: {
  open: boolean;
  onPress: () => void;
  iconOnly?: boolean;
  ref?: React.Ref<View>;
}) {
  const { t } = useTranslation();
  return (
    <Button
      ref={ref}
      variant={open ? "secondary" : "ghost"}
      // Only the toolbar says whether to drop the label; elsewhere it matches the md actions.
      size={iconOnly === false ? "sm" : "md"}
      leftIcon={TabletSmartphone}
      accessibilityLabel={t("simulators.title")}
      accessibilityState={open ? EXPANDED : COLLAPSED}
      onPress={onPress}
    >
      {iconOnly ? null : t("simulators.title")}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  column: {
    width: 360,
    maxWidth: "45%",
    minHeight: 0,
    borderLeftWidth: theme.borderWidth[1],
    borderLeftColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  fill: { flex: 1, minHeight: 0 },
  hidden: { display: "none" },
  scrollContent: { padding: theme.spacing[4] },
  // The panel pads its own scroll area, the same in a sheet as in the side column.
  sheetContent: { padding: 0 },
  heading: { gap: theme.spacing[1], marginBottom: theme.spacing[4] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  spacer: { flex: 1 },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  host: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  muted: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  devicePage: { gap: theme.spacing[4] },
  back: { alignItems: "flex-start" },
  deviceHeading: {
    gap: theme.spacing[1],
    paddingBottom: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
}));
