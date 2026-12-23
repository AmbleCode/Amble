import { useEffect, useRef } from "react";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DesktopSource } from "./source-chooser";
import { i18n } from "@/i18n/i18next";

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
        onError(i18n.t("remoteDesktopSession.autoOpen.desktopUnavailable"));
        return;
      }
      const screen = screenId
        ? availability.screens?.find((entry) => entry.id === screenId)
        : availability.screens?.[0];
      if (!screen) {
        onError(i18n.t("remoteDesktopSession.autoOpen.screenGone"));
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
        onError(i18n.t("remoteDesktopSession.autoOpen.gatewayUnavailable"));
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
        else onError(i18n.t("remoteDesktopSession.autoOpen.appUnavailable"));
        return undefined;
      })
      .catch(() => {
        if (!disposed) {
          completed = true;
          onError(i18n.t("remoteDesktopSession.autoOpen.appCheckFailed"));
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
