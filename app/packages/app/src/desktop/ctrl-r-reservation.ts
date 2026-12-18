import { getDesktopHost } from "./host";

let activeReservations = 0;

function syncDesktopCtrlRReservation(): void {
  const reserved = activeReservations > 0;
  void getDesktopHost()?.menu?.setReserveCtrlR?.(reserved);
}

/**
 * Reserves `Ctrl+R` for a focused composer or terminal so Electron's View -> Reload
 * accelerator on Windows/Linux does not hijack the keystroke while focus is inside it.
 */
export function acquireCtrlRReservation(): () => void {
  activeReservations += 1;
  if (activeReservations === 1) {
    syncDesktopCtrlRReservation();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeReservations = Math.max(0, activeReservations - 1);
    if (activeReservations === 0) {
      syncDesktopCtrlRReservation();
    }
  };
}

export function resetCtrlRReservationForTest(): void {
  activeReservations = 0;
}
