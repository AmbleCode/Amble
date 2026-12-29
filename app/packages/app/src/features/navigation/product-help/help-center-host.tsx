import { useCallback } from "react";
import { create } from "zustand";
import { AMBLE_ISSUES_URL } from "@/features/navigation/branding";
import { useAppDiagnosticStore } from "@/diagnostics/store";
import { useOpenOnboarding } from "@/onboarding/use-open-onboarding";
import { openExternalUrl } from "@/utils/open-external-url";
import { HelpCenterSheet } from "./help-center-sheet";

interface HelpCenterState {
  open: boolean;
  show: () => void;
  hide: () => void;
}

const useHelpCenterStore = create<HelpCenterState>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));

/** Opens the help center from a menu row whose own surface closes on select. */
export function openHelpCenter(): void {
  useHelpCenterStore.getState().show();
}

/** Mounted once in the app shell so the sheet outlives the menu that opened it. */
export function HelpCenterHost() {
  const open = useHelpCenterStore((state) => state.open);
  const hide = useHelpCenterStore((state) => state.hide);
  const openDiagnostic = useAppDiagnosticStore((state) => state.open);
  const openSetup = useOpenOnboarding();
  const openGuide = useCallback(() => {
    hide();
    openSetup?.();
  }, [hide, openSetup]);
  const openDiagnostics = useCallback(() => {
    hide();
    openDiagnostic();
  }, [hide, openDiagnostic]);
  const reportIssue = useCallback(() => {
    void openExternalUrl(AMBLE_ISSUES_URL);
  }, []);
  if (!open) return null;
  return (
    <HelpCenterSheet
      onClose={hide}
      onOpenGuide={openGuide}
      onDiagnostics={openDiagnostics}
      onReportIssue={reportIssue}
    />
  );
}
