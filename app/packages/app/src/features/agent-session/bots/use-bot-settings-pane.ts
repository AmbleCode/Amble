import { useCallback, useEffect, useState } from "react";
import type { SpecialistSettingsGroup } from "./dot-home";
import type { Dot, DotsData } from "./model";

interface BotSettingsSheet {
  /** True while the existing settings sheet is open for this bot. */
  isOpen(dotId: string): boolean;
  open(dotId: string): void;
  close(): void;
}

/**
 * The open bot's settings: a bar beside the work like Project settings, falling back to the
 * existing sheet only where there is no room for a bar. The bar shares the right-hand side with
 * the project pane, so opening one closes the other.
 */
export function useBotSettingsPane({
  data,
  destination,
  fits,
  settingsDot,
  sheet,
  projectPaneOpen,
  closeProjectPane,
}: {
  data: Pick<DotsData, "dots" | "tab" | "selectedDotId">;
  destination: unknown;
  fits: boolean;
  settingsDot: ((dotId: string | null) => void) | undefined;
  sheet: BotSettingsSheet;
  projectPaneOpen: boolean;
  closeProjectPane(): void;
}) {
  const [paneOpen, setPaneOpen] = useState(false);
  const [group, setGroup] = useState<SpecialistSettingsGroup | undefined>();
  // Bumped on every request for a group, so asking again reopens a group the person collapsed.
  const [groupKey, setGroupKey] = useState(0);
  const dot: Dot | undefined =
    !destination && data.tab === "dots"
      ? data.dots.find((entry) => entry.id === data.selectedDotId)
      : undefined;
  const dotId = dot?.id;
  const docked = fits && paneOpen && dotId ? dot : undefined;
  useEffect(() => {
    if (!fits || projectPaneOpen) setPaneOpen(false);
  }, [fits, projectPaneOpen]);
  useEffect(() => {
    if (!docked) return undefined;
    settingsDot?.(docked.id);
    return () => settingsDot?.(null);
  }, [docked, settingsDot]);
  const close = useCallback(() => setPaneOpen(false), []);
  /** Opens the bar for the open bot. Returns false when the caller should use the sheet. */
  const show = useCallback(
    (id: string, requested?: SpecialistSettingsGroup) => {
      if (!fits || id !== dotId) return false;
      closeProjectPane();
      setGroup(requested);
      setGroupKey((key) => key + 1);
      setPaneOpen(true);
      return true;
    },
    [fits, dotId, closeProjectPane],
  );
  const { isOpen, open, close: closeSheet } = sheet;
  const toggle = useCallback(() => {
    if (!dotId) return;
    if (!fits) {
      if (isOpen(dotId)) closeSheet();
      else open(dotId);
      return;
    }
    closeProjectPane();
    setGroup(undefined);
    setPaneOpen((current) => !current);
  }, [dotId, fits, isOpen, open, closeSheet, closeProjectPane]);
  return {
    dot,
    docked,
    group,
    groupKey,
    open: fits ? Boolean(docked) : Boolean(dot && isOpen(dot.id)),
    toggle,
    close,
    show,
  };
}
