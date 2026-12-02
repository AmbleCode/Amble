import type {
  StreamDesktopAvailability,
  StreamDesktopVirtualCreateResponse,
  StreamDesktopVirtualRemoveResponse,
  StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import { supportsVirtualDisplaySelection } from "@getpaseo/protocol/whole-desktop";

export interface VirtualDisplayActionsClient {
  getDesktopStatus(): Promise<{ availability: StreamDesktopAvailability }>;
  createVirtualDesktop?(
    mode: StreamVirtualDisplaySelection,
  ): Promise<StreamDesktopVirtualCreateResponse["payload"]>;
  removeVirtualDesktop?(screenId: string): Promise<StreamDesktopVirtualRemoveResponse["payload"]>;
}

export function supportsVirtualMode(
  capability: StreamDesktopAvailability["virtualDisplay"],
  mode: StreamVirtualDisplaySelection,
): boolean {
  return supportsVirtualDisplaySelection(capability, mode);
}

type ReplacementResult =
  | { status: "created"; screenId: string }
  | { status: "cancelled" }
  | { status: "failed"; error: string };

function registeredVirtualScreen(
  availability: StreamDesktopAvailability,
  screenId: string,
): boolean {
  return (
    availability.available &&
    availability.protocol === "native" &&
    availability.virtualDisplay?.activeScreenId === screenId &&
    availability.screens?.some((screen) => screen.id === screenId && screen.kind === "virtual") ===
      true
  );
}

function replacementPreflight(
  availability: StreamDesktopAvailability,
  screenId: string,
  mode: StreamVirtualDisplaySelection,
): string | null {
  if (
    !registeredVirtualScreen(availability, screenId) ||
    availability.virtualDisplay?.canRemove !== true
  )
    return "This connection no longer owns that virtual screen. Refresh its status.";
  if (
    availability.virtualDisplay.state !== "ready" ||
    !supportsVirtualMode(availability.virtualDisplay, mode)
  )
    return "Those display settings are no longer available. Refresh and choose again.";
  return null;
}

function canCreateReplacement(
  availability: StreamDesktopAvailability,
  mode: StreamVirtualDisplaySelection,
): boolean {
  return (
    availability.virtualDisplay?.state === "ready" &&
    !availability.virtualDisplay.activeScreenId &&
    supportsVirtualMode(availability.virtualDisplay, mode)
  );
}

function unknownReplacementError(removed: boolean, created: boolean): string {
  if (created)
    return "The replacement screen was created, but its status could not be checked. Refresh before viewing.";
  if (removed)
    return "The previous screen was removed. Replacement creation could not be confirmed; refresh before trying again.";
  return "The change could not be confirmed. Refresh virtual screen status before trying again.";
}

/** Uses only the creator's existing lease. A lost/unknown result never triggers a retry. */
export async function replaceVirtualDisplay({
  client,
  screenId,
  mode,
  isCurrent,
  onAvailabilityChange,
}: {
  client: VirtualDisplayActionsClient;
  screenId: string;
  mode: StreamVirtualDisplaySelection;
  isCurrent(): boolean;
  onAvailabilityChange(availability: StreamDesktopAvailability): void;
}): Promise<ReplacementResult> {
  let removed = false;
  let created = false;
  try {
    const before = (await client.getDesktopStatus()).availability;
    if (!isCurrent()) return { status: "cancelled" };
    onAvailabilityChange(before);
    const preflightError = replacementPreflight(before, screenId, mode);
    if (preflightError) return { status: "failed", error: preflightError };
    if (!client.removeVirtualDesktop || !client.createVirtualDesktop)
      return {
        status: "failed",
        error: "Update Amble on this device to change virtual screen settings.",
      };
    const removal = await client.removeVirtualDesktop(screenId);
    if (!isCurrent()) return { status: "cancelled" };
    if (removal.result.status !== "removed")
      return {
        status: "failed",
        error: "The virtual screen could not be removed. Refresh its status before trying again.",
      };
    removed = true;
    const empty = (await client.getDesktopStatus()).availability;
    if (!isCurrent()) return { status: "cancelled" };
    onAvailabilityChange(empty);
    if (!canCreateReplacement(empty, mode))
      return {
        status: "failed",
        error:
          "The previous screen was removed, but a replacement is not available. Refresh before creating a screen.",
      };
    const creation = await client.createVirtualDesktop(mode);
    if (!isCurrent()) return { status: "cancelled" };
    if (creation.result.status !== "created")
      return {
        status: "failed",
        error:
          "The previous screen was removed, but the replacement could not be created. Refresh before creating a screen.",
      };
    created = true;
    const next = (await client.getDesktopStatus()).availability;
    if (!isCurrent()) return { status: "cancelled" };
    onAvailabilityChange(next);
    const nextId = creation.result.screenId;
    if (!registeredVirtualScreen(next, nextId))
      return {
        status: "failed",
        error: "The replacement screen was created but is not ready to view. Refresh its status.",
      };
    return { status: "created", screenId: nextId };
  } catch {
    if (!isCurrent()) return { status: "cancelled" };
    return { status: "failed", error: unknownReplacementError(removed, created) };
  }
}
