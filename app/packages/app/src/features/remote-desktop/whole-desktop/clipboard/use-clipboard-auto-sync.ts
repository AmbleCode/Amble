import { useCallback, useEffect, useRef, useState } from "react";
import {
  createClipboardAutoSync,
  type ClipboardSyncAdapter,
  type ClipboardSyncContext,
  type ClipboardSyncStatus,
} from "./auto-sync";

const OFF: ClipboardSyncStatus = { state: "off", send: false };

/**
 * Per-session switch for automatic clipboard sync. Off whenever the session, lease, permission or
 * device changes, and never remembered between sessions. `manualPending` keeps it out of the way of the
 * explicit Send and Copy actions.
 */
export function useClipboardAutoSync(
  context: ClipboardSyncContext | null,
  adapter: ClipboardSyncAdapter,
  manualPending: boolean,
) {
  const [enabled, setEnabled] = useState(false);
  const [includeImages, setIncludeImagesState] = useState(false);
  const [status, setStatus] = useState<ClipboardSyncStatus>(OFF);
  const live = useRef({ context, adapter, manualPending, includeImages });
  live.current = { context, adapter, manualPending, includeImages };
  const [sync] = useState(() =>
    createClipboardAutoSync({
      context: () => live.current.context,
      adapter: {
        readText: () => live.current.adapter.readText(),
        writeText: (text) => live.current.adapter.writeText(text),
        ...(live.current.adapter.readPng ? { readPng: () => live.current.adapter.readPng!() } : {}),
        ...(live.current.adapter.writePng
          ? { writePng: (png: Uint8Array) => live.current.adapter.writePng!(png) }
          : {}),
        ...(live.current.adapter.isConcealed
          ? { isConcealed: () => live.current.adapter.isConcealed!() }
          : {}),
      },
      includeImages: () => live.current.includeImages,
      manualPending: () => live.current.manualPending,
      status: setStatus,
    }),
  );
  const available = Boolean(context?.allowed && context.control);
  const scope = context?.scope;
  const sessionId = context?.sessionId;
  const client = context?.client;
  // Any change of session, lease, or permission ends sync and turns the switch back off.
  useEffect(() => {
    return () => {
      sync.stop();
      setEnabled(false);
      setIncludeImagesState(false);
    };
  }, [sync, scope, sessionId, client, available]);
  useEffect(() => {
    if (enabled && available) sync.start();
    else sync.stop();
  }, [enabled, available, sync]);
  // A stop the controller chose (denied, permission, ended) turns the switch off but keeps the reason.
  useEffect(() => {
    if (status.state === "stopped") setEnabled(false);
  }, [status.state]);
  const setIncludeImages = useCallback((value: boolean) => setIncludeImagesState(value), []);
  const toggle = useCallback(() => setEnabled((value) => !value), []);
  return {
    available,
    enabled: enabled && available,
    includeImages,
    status: available ? status : OFF,
    toggle,
    setIncludeImages,
  };
}
