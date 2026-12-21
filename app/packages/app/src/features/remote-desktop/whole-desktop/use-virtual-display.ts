import { useCallback, useEffect, useRef, useState } from "react";
import type {
  StreamDesktopAvailability,
  StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import type { DesktopSource } from "./source-chooser";
import { rememberDesktopStatus } from "./desktop-status-cache";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  replaceVirtualDisplay,
  supportsVirtualMode,
  type VirtualDisplayActionsClient,
} from "./virtual-display-actions";

type VirtualDisplayClient = VirtualDisplayActionsClient;

function actionError(action: "create" | "remove", reason?: string): string {
  if (reason === "busy") return "A virtual screen is already in use. Refresh its status.";
  if (reason === "invalid-mode")
    return "That resolution is no longer available. Refresh and choose again.";
  if (reason === "not-owned") return "This connection does not own that virtual screen.";
  if (reason === "not-ready") return "Virtual Screen setup is not ready. Refresh its status.";
  return action === "create"
    ? "The virtual screen could not be created. Refresh its status and try again."
    : "The virtual screen could not be removed. Refresh its status and try again.";
}

function canCreateVirtualDisplay(
  capability: StreamDesktopAvailability["virtualDisplay"],
  mode: StreamVirtualDisplaySelection,
): boolean {
  return Boolean(
    capability?.state === "ready" &&
    !capability.activeScreenId &&
    supportsVirtualMode(capability, mode),
  );
}

function hasRegisteredVirtualScreen(next: StreamDesktopAvailability, screenId: string): boolean {
  return Boolean(
    next.available &&
    next.protocol === "native" &&
    next.virtualDisplay?.activeScreenId === screenId &&
    next.screens?.some((screen) => screen.id === screenId && screen.kind === "virtual"),
  );
}

/** A display is owned by the authenticated host connection, independently of a viewer stream. */
export function useVirtualDisplay({
  serverId,
  client,
  connected,
  availability,
  onAvailabilityChange,
  onOpen,
  onRefresh,
}: {
  serverId: string;
  client: VirtualDisplayClient | null;
  connected: boolean;
  availability: StreamDesktopAvailability | null;
  onAvailabilityChange(availability: StreamDesktopAvailability | null): void;
  onOpen(source: DesktopSource): void;
  onRefresh(): void;
}) {
  const currentHost = useRef(serverId);
  const currentConnection = useRef({ client, connected });
  const generation = useRef(0);
  const mounted = useRef(true);
  const pending = useRef(false);
  const [feedback, setFeedbackState] = useState({
    serverId,
    generation: 0,
    busy: false,
    error: "",
  });
  const setFeedback = useCallback(
    (value: { serverId: string; busy: boolean; error: string }) =>
      setFeedbackState({ ...value, generation: generation.current }),
    [],
  );
  if (
    currentHost.current !== serverId ||
    currentConnection.current.client !== client ||
    currentConnection.current.connected !== connected
  ) {
    currentHost.current = serverId;
    currentConnection.current = { client, connected };
    generation.current += 1;
    pending.current = false;
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, []);
  const feedbackCurrent =
    feedback.serverId === serverId && feedback.generation === generation.current;
  const busy = feedbackCurrent && feedback.busy;
  const error = feedbackCurrent ? feedback.error : "";

  const create = useCallback(
    async (mode: StreamVirtualDisplaySelection) => {
      const capability = availability?.virtualDisplay;
      if (
        !client?.createVirtualDesktop ||
        !connected ||
        !canCreateVirtualDisplay(capability, mode) ||
        pending.current
      ) {
        return;
      }
      pending.current = true;
      const requestGeneration = generation.current;
      const isCurrent = () =>
        mounted.current &&
        currentHost.current === serverId &&
        generation.current === requestGeneration;
      setFeedback({ serverId, busy: true, error: "" });
      let created = false;
      try {
        const { result } = await client.createVirtualDesktop(mode);
        if (!isCurrent()) return;
        if (result.status !== "created") {
          setFeedback({ serverId, busy: false, error: actionError("create", result.reason) });
          return;
        }
        created = true;
        const status = await client.getDesktopStatus();
        const next: StreamDesktopAvailability = status.availability;
        if (!isCurrent()) return;
        rememberDesktopStatus(client, next);
        onAvailabilityChange(next);
        if (hasRegisteredVirtualScreen(next, result.screenId)) {
          setFeedback({ serverId, busy: false, error: "" });
          onOpen({ kind: "screen", id: result.screenId });
        } else {
          setFeedback({
            serverId,
            busy: false,
            error: "The virtual screen was created but is not ready to view. Refresh its status.",
          });
          onRefresh();
        }
      } catch {
        if (isCurrent()) {
          setFeedback({
            serverId,
            busy: false,
            error: created
              ? "The virtual screen was created, but its status could not be checked. Refresh before viewing."
              : "Creation could not be confirmed. Refresh virtual screen status before trying again.",
          });
        }
      } finally {
        if (isCurrent()) pending.current = false;
      }
    },
    [
      availability,
      client,
      connected,
      onAvailabilityChange,
      onOpen,
      onRefresh,
      serverId,
      setFeedback,
    ],
  );

  const remove = useCallback(
    async (screenId: string) => {
      if (
        !client?.removeVirtualDesktop ||
        !connected ||
        availability?.virtualDisplay?.activeScreenId !== screenId ||
        availability?.virtualDisplay?.canRemove !== true ||
        pending.current
      ) {
        return;
      }
      pending.current = true;
      const requestGeneration = generation.current;
      const isCurrent = () =>
        mounted.current &&
        currentHost.current === serverId &&
        generation.current === requestGeneration;
      setFeedback({ serverId, busy: true, error: "" });
      let removed = false;
      try {
        const { result } = await client.removeVirtualDesktop(screenId);
        if (!isCurrent()) return;
        if (result.status !== "removed") {
          setFeedback({ serverId, busy: false, error: actionError("remove", result.reason) });
          return;
        }
        removed = true;
        const status = await client.getDesktopStatus();
        const next: StreamDesktopAvailability = status.availability;
        if (!isCurrent()) return;
        rememberDesktopStatus(client, next);
        onAvailabilityChange(next);
        setFeedback({ serverId, busy: false, error: "" });
        onRefresh();
      } catch {
        if (isCurrent()) {
          setFeedback({
            serverId,
            busy: false,
            error: removed
              ? "The screen was removed, but its status could not be checked. Refresh to confirm."
              : "Removal could not be confirmed. Refresh virtual screen status before trying again.",
          });
        }
      } finally {
        if (isCurrent()) pending.current = false;
      }
    },
    [availability, client, connected, onAvailabilityChange, onRefresh, serverId, setFeedback],
  );

  const change = useCallback(
    async (screenId: string, mode: StreamVirtualDisplaySelection) => {
      const capability = availability?.virtualDisplay;
      if (
        !client?.createVirtualDesktop ||
        !client.removeVirtualDesktop ||
        !connected ||
        capability?.state !== "ready" ||
        capability.activeScreenId !== screenId ||
        capability.canRemove !== true ||
        !supportsVirtualMode(capability, mode) ||
        pending.current
      )
        return false;
      pending.current = true;
      const requestGeneration = generation.current;
      const isCurrent = () =>
        mounted.current &&
        currentHost.current === serverId &&
        generation.current === requestGeneration;
      setFeedback({ serverId, busy: true, error: "" });
      try {
        const confirmed = await confirmDialog({
          title: "Apply virtual screen settings?",
          message:
            "This removes the current virtual screen and creates a replacement. All viewers of this screen will disconnect, and windows on it may move to another display. Your physical display settings stay unchanged.",
          confirmLabel: "Apply and reconnect",
          destructive: true,
        });
        if (!isCurrent()) return false;
        if (!confirmed) {
          setFeedback({ serverId, busy: false, error: "" });
          return false;
        }
        const result = await replaceVirtualDisplay({
          client,
          screenId,
          mode,
          isCurrent,
          onAvailabilityChange,
        });
        if (!isCurrent()) return false;
        if (result.status === "failed") {
          setFeedback({ serverId, busy: false, error: result.error });
          onRefresh();
          return false;
        }
        setFeedback({ serverId, busy: false, error: "" });
        if (result.status === "created") {
          onOpen({ kind: "screen", id: result.screenId });
          return true;
        }
        return false;
      } catch {
        if (isCurrent())
          setFeedback({
            serverId,
            busy: false,
            error: "Display settings could not be confirmed. Refresh and try again.",
          });
        return false;
      } finally {
        if (isCurrent()) pending.current = false;
      }
    },
    [
      availability,
      client,
      connected,
      onAvailabilityChange,
      onOpen,
      onRefresh,
      serverId,
      setFeedback,
    ],
  );

  return { create, remove, change, busy, error };
}
