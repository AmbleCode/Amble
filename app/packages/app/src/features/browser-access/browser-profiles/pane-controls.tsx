import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { ProfileSelector } from "@/desktop/browser/pane/profile-selector.electron";
import { useToast } from "@/contexts/toast-context";
import type { BrowserProfileColor, BrowserProfilesBridge } from "./contracts";
import { useBrowserProfilesModel } from "./use-model";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { getDesktopHost } from "@/desktop/host";
import type { BrowserRecord } from "@/desktop/browser/store";
import type { RenderBrowserAppControls } from "@/desktop/browser/pane/app-controls";
import { BrowserProfilesPanel, confirmProfileSwitch } from "./panel";
import type { BrowserProfileSwitchTarget } from "./model";

const PROFILE_MODAL_HEADER = { title: "Browser profiles" };

type ProfileTriggerStyle = (state: {
  hovered?: boolean;
  pressed?: boolean;
}) => StyleProp<ViewStyle>;

export function BrowserProfilesToolbarAction({
  browser,
  appControls,
  onOpen,
  style,
  switchTarget,
}: {
  browser: BrowserRecord | null;
  appControls: RenderBrowserAppControls | undefined;
  onOpen(): void;
  style: ProfileTriggerStyle;
  switchTarget: BrowserProfileSwitchTarget;
}) {
  const bridge = getDesktopHost()?.browser?.profiles;
  if (appControls || browser?.profilePartition || !bridge) return null;
  return (
    <BrowserProfilePicker
      bridge={bridge}
      onOpen={onOpen}
      style={style}
      switchTarget={switchTarget}
    />
  );
}

function BrowserProfilePicker({
  bridge,
  onOpen,
  style,
  switchTarget,
}: {
  bridge: BrowserProfilesBridge;
  onOpen(): void;
  style: ProfileTriggerStyle;
  switchTarget: BrowserProfileSwitchTarget;
}) {
  const toast = useToast();
  const model = useBrowserProfilesModel(bridge, switchTarget.currentProfileId);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const profiles = useMemo(
    () =>
      state.profiles.map(({ id, name, color }) => ({
        slug: id,
        name,
        color: color ?? null,
      })),
    [state.profiles],
  );
  const pick = useCallback(
    async (id: string) => {
      if (id === switchTarget.currentProfileId || model.getState().busy) return;
      await model.refresh();
      if (!switchTarget.isCurrent() || model.getState().busy) return;
      const available = model.getState().profiles.some((profile) => profile.id === id);
      if (!available) {
        toast.error("This browser profile is no longer available.");
        return;
      }
      model.selectProfile(id);
      await model.switchProfile(switchTarget, confirmProfileSwitch);
      const error = model.getState().error;
      if (error) toast.error(error);
    },
    [model, switchTarget, toast],
  );
  const create = useCallback(
    async (name: string, color: BrowserProfileColor) => {
      if (!switchTarget.isCurrent() || model.getState().busy)
        return "Browser profiles are busy. Try again.";
      model.setName(name);
      model.setColor(color);
      await model.create();
      return model.getState().error;
    },
    [model, switchTarget],
  );
  return (
    <ProfileSelector
      selectedSlug={switchTarget.currentProfileId}
      profiles={profiles}
      triggerStyle={style}
      refresh={model.refresh}
      onSelect={pick}
      onCreate={create}
      onManage={onOpen}
    />
  );
}

export function BrowserProfilesModal({
  browser,
  appControls,
  open,
  presented,
  onClose,
  scopeKey,
  switchTarget,
}: {
  browser: BrowserRecord | null;
  appControls: RenderBrowserAppControls | undefined;
  open: boolean;
  presented: boolean;
  onClose(): void;
  scopeKey: string;
  switchTarget: BrowserProfileSwitchTarget;
}) {
  if (appControls || browser?.profilePartition) return null;
  return (
    <AdaptiveModalSheet
      keepMounted
      visible={open && presented}
      webOverlay
      header={PROFILE_MODAL_HEADER}
      onClose={onClose}
    >
      <BrowserProfilesPanel
        heading={false}
        active={open && presented}
        bridge={getDesktopHost()?.browser?.profiles}
        scopeKey={scopeKey}
        initialProfileId={browser?.profileId ?? "default"}
        switchTarget={switchTarget}
      />
    </AdaptiveModalSheet>
  );
}
