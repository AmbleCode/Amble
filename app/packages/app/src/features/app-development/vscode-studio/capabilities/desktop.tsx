import { createElement } from "react";
import { RemoteDesktopScreen } from "../../../remote-desktop/whole-desktop";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createStudioDesktopScopeAdapter } from "./desktop-contract";

/** Compose the existing desktop UI and RTC/input/quality owners with the selected real client. */
export function createStudioDesktopCapabilityAdapter(deps: {
  selectedServerId(): string | null;
  getClient(serverId: string): DaemonClient | null;
}) {
  return createStudioDesktopScopeAdapter({
    ...deps,
    render: (input: Parameters<typeof RemoteDesktopScreen>[0]) =>
      createElement(RemoteDesktopScreen, input),
  });
}
