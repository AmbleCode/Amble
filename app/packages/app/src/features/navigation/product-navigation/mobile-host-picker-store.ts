import { create } from "zustand";

interface MobileHostPickerState {
  open: boolean;
  openPicker(): void;
  closePicker(): void;
}

/**
 * Open state for the compact host picker.
 *
 * The picker sheet is rendered by `MobileSidebar` outside `MobilePanelOverlay`,
 * beside the panel rather than inside it, the same way the import sheet is
 * hosted outside the compact sidebar. Keeping the trigger and the sheet apart
 * lets the sheet present from the app root on iOS, where a sheet mounted inside
 * the animated panel does not appear.
 */
export const useMobileHostPickerStore = create<MobileHostPickerState>((set) => ({
  open: false,
  openPicker: () => set({ open: true }),
  closePicker: () => set({ open: false }),
}));
