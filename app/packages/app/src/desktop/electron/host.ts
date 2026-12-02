// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { DesktopHostBridge } from "@/desktop/host";

export function getElectronHost(): DesktopHostBridge | null {
  if (typeof window === "undefined") {
    return null;
  }
  // Older installed preloads expose only the legacy bridge name.
  const host = window.ambleDesktop ?? window.paseoDesktop;
  if (!host || typeof host !== "object") {
    return null;
  }
  return host;
}
