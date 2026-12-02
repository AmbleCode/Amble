export interface SheetPresentation {
  presented: boolean;
  close: boolean;
}

export const INITIAL_SHEET_PRESENTATION: SheetPresentation = {
  presented: false,
  close: false,
};

/**
 * Maps a `BottomSheetModal` `onChange` index onto the controlled open state of the sheet that
 * owns it.
 *
 * A native dismissal can finish without delivering `onDismiss` (an interrupted close), which
 * leaves the controlled `open`/`visible` prop stuck true and the trigger unable to reopen the
 * sheet. The sheet's own `onChange(-1)` is the remaining signal, but a stacked sheet can report
 * `-1` without ever closing, so only close after the sheet actually reached a presented index.
 */
export function trackSheetPresentation(
  previous: SheetPresentation,
  index: number,
): SheetPresentation {
  if (index >= 0) {
    return { presented: true, close: false };
  }
  return { presented: false, close: previous.presented };
}

// Combobox kept its original names when this helper became shared with every sheet.
export type ComboboxSheetPresentation = SheetPresentation;
export const INITIAL_COMBOBOX_SHEET_PRESENTATION = INITIAL_SHEET_PRESENTATION;
export const trackComboboxSheetPresentation = trackSheetPresentation;
