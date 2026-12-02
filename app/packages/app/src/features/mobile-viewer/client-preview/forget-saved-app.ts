import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { ClientPreviewBridge } from "./contracts";

type SavedApp = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];

/** Display eligibility only. The saved-record owner independently validates every request. */
export function canForgetSavedApp(connection: SavedApp): boolean {
  return connection.appOnly === true && !connection.connectionId.startsWith("account:");
}

/** Confirms a device-local record change and delegates persistence to its existing owner. */
export function useForgetSavedApp({
  bridge,
  connections,
  onForgot,
}: {
  bridge?: ClientPreviewBridge;
  connections: readonly SavedApp[];
  onForgot(connectionId: string): void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const current = useRef(connections);
  current.current = connections;
  const lifetime = useRef(0);
  useEffect(
    () => () => {
      lifetime.current++;
    },
    [],
  );
  const forget = useCallback(
    async (connectionId: string) => {
      if (pending.current || !bridge?.forgetConnection) return;
      const connection = current.current.find((app) => app.connectionId === connectionId);
      if (!connection || !canForgetSavedApp(connection)) return;
      pending.current = true;
      const revision = lifetime.current;
      setPendingId(connectionId);
      setError(null);
      let removed = false;
      try {
        const confirmed = await confirmDialog({
          title: t("clientPreview.savedApp.forgetTitle", {
            defaultValue: "Forget {{appName}} on this device?",
            appName: connection.label,
          }),
          message: t("clientPreview.savedApp.forgetMessage", {
            defaultValue:
              "Remove this saved app from this device. Host access, other apps and computer pairings stay unchanged. You can add it again with an invitation.",
          }),
          confirmLabel: t("clientPreview.savedApp.forgetConfirm", { defaultValue: "Forget app" }),
          cancelLabel: t("clientPreview.savedApp.cancel", { defaultValue: "Cancel" }),
          destructive: true,
        });
        if (!confirmed || lifetime.current !== revision) return;
        const selected = current.current.find((app) => app.connectionId === connectionId);
        if (!selected || !canForgetSavedApp(selected)) return;
        await bridge.forgetConnection(connectionId);
        removed = true;
        if (lifetime.current === revision) await onForgot(connectionId);
      } catch (cause) {
        if (lifetime.current !== revision) return;
        const code = cause instanceof Error ? cause.message : "";
        if (removed)
          setError(
            "PREVIEW_CLIENT_FAILED · " +
              t("clientPreview.savedApp.forgetRefreshFailed", {
                defaultValue:
                  "The saved app was removed. Refresh the app list to update this view.",
              }),
          );
        else if (code === "PREVIEW_ACCESS_DENIED")
          setError(
            "PREVIEW_ACCESS_DENIED · " +
              t("clientPreview.savedApp.forgetDenied", {
                defaultValue:
                  "This saved app cannot be forgotten here. Refresh the app list and try again.",
              }),
          );
        else if (code === "PREVIEW_CLIENT_UNAVAILABLE")
          setError(
            "PREVIEW_CLIENT_UNAVAILABLE · " +
              t("clientPreview.savedApp.forgetUnavailable", {
                defaultValue: "Update Amble to forget this saved app on this device.",
              }),
          );
        else if (code === "PREVIEW_CREDENTIALS_UNAVAILABLE")
          setError(
            "PREVIEW_CREDENTIALS_UNAVAILABLE · " +
              t("clientPreview.savedApp.forgetStorageFailed", {
                defaultValue:
                  "The saved app could not be removed. Unlock this device and try again.",
              }),
          );
        else
          setError(
            "PREVIEW_CLIENT_FAILED · " +
              t("clientPreview.savedApp.forgetFailed", {
                defaultValue:
                  "The saved app could not be removed. Refresh the app list and try again.",
              }),
          );
      } finally {
        pending.current = false;
        if (lifetime.current === revision) setPendingId(null);
      }
    },
    [bridge, onForgot, t],
  );
  return { forget: bridge?.forgetConnection ? forget : undefined, pendingId, error };
}
