import { Button } from "@/components/ui/button";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { getDesktopHost } from "@/desktop/host";
import type { BrowserRecord } from "@/desktop/browser/store";
import type { RenderBrowserAppControls } from "@/desktop/browser/pane/app-controls";
import { BrowserProfilesPanel } from "./panel";
import type { BrowserProfileSwitchTarget } from "./model";

const PROFILE_MODAL_HEADER = { title: "Browser profiles" };

export function BrowserProfilesToolbarAction({
  browser,
  appControls,
  onOpen,
}: {
  browser: BrowserRecord | null;
  appControls: RenderBrowserAppControls | undefined;
  onOpen(): void;
}) {
  if (appControls || browser?.profilePartition) return null;
  return (
    <Button size="sm" variant="ghost" accessibilityLabel="Browser profiles" onPress={onOpen}>
      Profiles
    </Button>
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
