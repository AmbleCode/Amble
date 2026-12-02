import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { AppState } from "react-native";
import { useStableEvent } from "@/hooks/use-stable-event";
import { createPreviewIdleController } from "./controller";
import { PreviewActivityBoundary } from "./activity";
import { resolvePreviewInactivityPolicy, type PreviewInactivityPolicy } from "./route-policy";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";

export const schedulePreviewIdle = (callback: () => void, delay: number) => {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
};

/** A sheet or standalone viewer delegates expiry to its ordinary close owner. */
export function IdlePreview({
  identity,
  enabled = true,
  inactivityRoute,
  idleSettings,
  onIdle,
  subscribeActivity,
  children,
}: {
  identity: string;
  enabled?: boolean;
  /** Read-only classification from this exact admitted viewer/transport owner. */
  inactivityRoute?: "local" | "relay";
  idleSettings?: PreviewIdleSettings;
  onIdle(): void;
  subscribeActivity?(listener: () => void): () => void;
  children: ReactNode;
}) {
  const policyRef = useRef<PreviewInactivityPolicy | undefined>(undefined);
  const policy = resolvePreviewInactivityPolicy(
    { ownerIdentity: identity, establishedRoute: inactivityRoute ?? null, idleSettings },
    policyRef.current,
  );
  policyRef.current = policy;
  const clockEnabled = enabled;
  const close = useStableEvent(onIdle);
  const controller = useRef<ReturnType<typeof createPreviewIdleController> | null>(null);
  useEffect(() => {
    if (!clockEnabled) return;
    const current = createPreviewIdleController({
      now: Date.now,
      schedule: schedulePreviewIdle,
      close,
    });
    controller.current = current;
    current.sync([{ key: identity, identity }]);
    const subscription = AppState.addEventListener("change", () => current.check());
    const check = () => current.check();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", check);
    return () => {
      controller.current = null;
      current.dispose();
      subscription?.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", check);
    };
  }, [close, clockEnabled, identity]);
  const activity = useCallback(() => controller.current?.activity(identity), [identity]);
  useEffect(() => {
    if (clockEnabled)
      controller.current?.sync([
        { key: identity, identity, timeoutMs: policy.timeoutMs },
      ]);
  }, [clockEnabled, identity, policy.timeoutMs]);
  useEffect(
    () => (clockEnabled ? subscribeActivity?.(activity) : undefined),
    [activity, clockEnabled, subscribeActivity],
  );
  // Route policy changes the clock, never the retained guest ancestry.
  // With no controller, forwarded activity is a no-op.
  return <PreviewActivityBoundary onActivity={activity}>{children}</PreviewActivityBoundary>;
}
