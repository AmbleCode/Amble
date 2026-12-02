import { useEffect, useRef, useState } from "react";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

/** Launch is explicit. Listing, polling and reconnecting never start an app. */
export function useAppLaunch(
  serverId: string,
  source: StreamSource,
  onOpen: (source: StreamSource, focus: boolean) => void,
) {
  const client = useHostRuntimeClient(serverId);
  const pending = useRef<AbortController | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [serverId, source.sourceId],
  );

  const start = async () => {
    if (!client || pending.current || source.launchAvailable !== true) return;
    const controller = new AbortController();
    pending.current = controller;
    setStarting(true);
    setError(null);
    try {
      const response = await client.launchStreamApp(source.sourceId);
      if (controller.signal.aborted) return;
      if (response.result.status !== "started") {
        setError(
          `Could not start this app. Check access and the saved app on this computer. (${response.result.code})`,
        );
        return;
      }
      const deadline = Date.now() + 60_000;
      while (!controller.signal.aborted && Date.now() < deadline) {
        const { sources } = await client.listStreamApps();
        if (controller.signal.aborted) return;
        const opened = sources.find((item) => item.sourceId === source.sourceId);
        if (!opened) {
          setError("This app is no longer shared with you. (STREAM_REVOKED)");
          return;
        }
        if (opened.available === true) {
          onOpen(opened, true);
          return;
        }
        await waitForWindow(controller.signal);
      }
      if (!controller.signal.aborted)
        setError(
          "Start was sent, but no app window is available yet. Check the app on this computer. (STREAM_UNAVAILABLE)",
        );
    } catch {
      if (!controller.signal.aborted)
        setError(
          "Could not confirm the app started. Reconnect and check its status before trying again. (STREAM_UNAVAILABLE)",
        );
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setStarting(false);
      }
    }
  };
  return { start, starting, error };
}

function waitForWindow(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      // Timer and abort share one guarded settlement.
      // oxlint-disable-next-line promise/no-multiple-resolved
      resolve();
    };
    const timer = setTimeout(done, 1000);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}
