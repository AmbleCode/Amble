import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openStudioPreview } from "@/features/app-development/app-preview/viewing/index";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type { ShareAppTarget } from "./share-target";

/** Preview the exact share target; never run a build or mint a viewer invitation. */
export function useSharePreview({
  serverId,
  target,
  generation,
  active,
  connected,
  onOpened,
}: {
  serverId: string;
  target: ShareAppTarget | null;
  generation: number;
  active: boolean;
  connected: boolean;
  onOpened(): void;
}) {
  const compact = useIsCompactFormFactor();
  const key = JSON.stringify([serverId, target, generation]);
  const context = useRef({ key, active, connected });
  context.current = { key, active, connected };
  const mounted = useRef(true);
  const inFlight = useRef<{ key: string; attempt: number } | null>(null);
  const attempt = useRef(0);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    attempt.current++;
    inFlight.current = null;
    setPendingKey(null);
    setFailure(null);
    const counter = attempt;
    return () => {
      mounted.current = false;
      counter.current++;
    };
  }, [key, active, connected]);
  const isPending = useCallback(() => inFlight.current?.key === key, [key]);
  const open = useCallback(async () => {
    if (
      !mounted.current ||
      context.current.key !== key ||
      !context.current.active ||
      !target ||
      !context.current.connected ||
      inFlight.current?.key === key
    )
      return;
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId,
      workspaceId: target.workspaceId,
    });
    if (!workspaceKey) return;
    const request = ++attempt.current;
    const current = () =>
      mounted.current &&
      attempt.current === request &&
      context.current.key === key &&
      context.current.active;
    inFlight.current = { key, attempt: request };
    setPendingKey(key);
    setFailure(null);
    try {
      await openStudioPreview({
        workspaceKey,
        url: "",
        isCompact: compact,
        serviceScriptName: target.scriptName,
        remoteTarget: {
          serverId,
          workspaceId: target.workspaceId,
          scriptName: target.scriptName,
        },
      });
      if (current() && context.current.connected) onOpened();
    } catch {
      if (current())
        setFailure({
          key,
          message:
            "Could not open this app. Check the computer connection and app status, then retry. (PREVIEW_START_FAILED)",
        });
    } finally {
      if (inFlight.current?.attempt === request) inFlight.current = null;
      if (current()) setPendingKey(null);
    }
  }, [serverId, target, onOpened, key, compact]);
  return {
    open,
    isPending,
    pending: pendingKey === key,
    message: failure?.key === key ? failure.message : "",
  };
}
