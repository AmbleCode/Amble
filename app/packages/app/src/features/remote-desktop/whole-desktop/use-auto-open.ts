import { useEffect, useRef } from "react";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DesktopSource } from "./source-chooser";

export type AutoOpenTarget =
  | { kind: "desktop"; screenId?: string }
  | { kind: "legacy" }
  | { kind: "host-app"; sourceId: string };

/** Saved App destinations and moved tabs reopen only after a fresh host check. */
export function useAutoOpenDesktopTarget(input: {
  serverId: string;
  target?: AutoOpenTarget;
  availability: StreamDesktopAvailability | null;
  client: DaemonClient | null;
  connected: boolean;
  onDesktop(source: DesktopSource): void;
  onLegacy?(): void;
  onApp(source: StreamSource): void;
  onError(message: string): void;
}) {
  const attempted = useRef("");
  const { serverId, client, connected, onDesktop, onLegacy, onApp, onError } = input;
  const targetKind = input.target?.kind;
  const screenId = input.target?.kind === "desktop" ? input.target.screenId : undefined;
  const sourceId = input.target?.kind === "host-app" ? input.target.sourceId : undefined;
  const targetKey = `${targetKind ?? ""}:${sourceId ?? screenId ?? "primary"}`;
  const relevantAvailability =
    input.target?.kind === "desktop" || input.target?.kind === "legacy" ? input.availability : null;
  useEffect(() => {
    if (!targetKind) return;
    const key = `${serverId}:${targetKey}`;
    if (attempted.current === key) return;
    if (!connected || !client) {
      attempted.current = "";
      return;
    }
    if (targetKind === "desktop") {
      const availability = relevantAvailability;
      if (!availability) return;
      attempted.current = key;
      if (!availability.available || availability.protocol !== "native") {
        onError(
          "The saved desktop is unavailable on this computer. Choose another App destination.",
        );
        return;
      }
      const screen = screenId
        ? availability.screens?.find((entry) => entry.id === screenId)
        : availability.screens?.[0];
      if (!screen) {
        onError("The saved desktop screen is no longer available. Choose another screen.");
        return;
      }
      onDesktop({ kind: "screen", id: screen.id });
      return;
    }
    if (targetKind === "legacy") {
      const availability = relevantAvailability;
      if (!availability) return;
      attempted.current = key;
      if (!availability.available || availability.protocol === "native" || !onLegacy) {
        onError("The saved desktop gateway is unavailable. Choose another desktop source.");
        return;
      }
      onLegacy();
      return;
    }
    if (!sourceId) return;
    attempted.current = key;
    let disposed = false;
    let completed = false;
    void client
      .listStreamApps()
      .then((response) => {
        if (disposed) return;
        completed = true;
        const source = response.sources.find((entry) => entry.sourceId === sourceId);
        if (source) onApp(source);
        else
          onError(
            "The saved Quick Access app is unavailable or no longer shared. Choose another App destination.",
          );
        return undefined;
      })
      .catch(() => {
        if (!disposed) {
          completed = true;
          onError("The saved Quick Access app could not be checked. Reconnect and try again.");
        }
      });
    return () => {
      disposed = true;
      if (!completed && attempted.current === key) attempted.current = "";
    };
  }, [
    serverId,
    targetKey,
    targetKind,
    screenId,
    sourceId,
    relevantAvailability,
    client,
    connected,
    onDesktop,
    onLegacy,
    onApp,
    onError,
  ]);
}
