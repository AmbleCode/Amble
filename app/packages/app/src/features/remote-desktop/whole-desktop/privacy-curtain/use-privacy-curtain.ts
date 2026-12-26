import { useCallback, useEffect, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

/** How often a covered session asks the host whether the screen is still hidden. */
export const PRIVACY_CURTAIN_POLL_MS = 5_000;

export type PrivacyCurtainFeedback = "shownAtComputer" | "couldNotHide" | null;

interface Options {
  client: Pick<DaemonClient, "setDesktopPrivacyCurtain"> | null;
  sessionId: string | null;
  /** The host advertised the capability and its owner allows it. */
  offered: boolean;
  /** This session holds desktop control and is live. */
  ready: boolean;
}

/**
 * Person-only control for hiding the host computer's screen. The cover is lifted when this view
 * goes away, and a change made at the computer itself (the emergency key) is noticed by polling.
 */
export function usePrivacyCurtain(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<PrivacyCurtainFeedback>(null);
  const activeRef = useRef(false);
  const mounted = useRef(true);
  const usable = options.offered && options.ready && options.client !== null && !!options.sessionId;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setCovered = useCallback((value: boolean) => {
    activeRef.current = value;
    setActive(value);
  }, []);

  const send = useCallback(async (action: "engage" | "release" | "status") => {
    const target = latest.current;
    if (!target.client || !target.sessionId) return null;
    const response = await target.client.setDesktopPrivacyCurtain({
      sessionId: target.sessionId,
      action,
    });
    return response.result;
  }, []);

  const toggle = useCallback(async () => {
    if (pending || !latest.current.offered || !latest.current.ready) return;
    const wanted = activeRef.current ? "release" : "engage";
    setPending(true);
    setFeedback(null);
    try {
      const result = await send(wanted);
      if (!mounted.current) return;
      if (result?.status === "applied") {
        setCovered(result.active);
        setFeedback(null);
      } else setFeedback("couldNotHide");
    } catch {
      if (mounted.current) setFeedback("couldNotHide");
    } finally {
      if (mounted.current) setPending(false);
    }
  }, [pending, send, setCovered]);

  // While covered, notice a dismissal made at the computer.
  useEffect(() => {
    if (!active || !usable) return undefined;
    const timer = setInterval(() => {
      void send("status").then(
        (result) => {
          if (!mounted.current || result?.status !== "applied" || result.active) return;
          setCovered(false);
          setFeedback("shownAtComputer");
          return undefined;
        },
        () => undefined,
      );
    }, PRIVACY_CURTAIN_POLL_MS);
    return () => clearInterval(timer);
  }, [active, usable, send, setCovered]);

  // Losing control or the capability while covered: show the host screen again.
  useEffect(() => {
    if (usable || !activeRef.current) return;
    setCovered(false);
    const target = latest.current;
    if (target.client && target.sessionId)
      void target.client
        .setDesktopPrivacyCurtain({ sessionId: target.sessionId, action: "release" })
        .catch(() => undefined);
  }, [usable, setCovered]);
  // Leaving the session view: show the host screen again.
  useEffect(
    () => () => {
      if (!activeRef.current) return;
      const target = latest.current;
      if (target.client && target.sessionId)
        void target.client
          .setDesktopPrivacyCurtain({ sessionId: target.sessionId, action: "release" })
          .catch(() => undefined);
    },
    [],
  );

  return { offered: usable, active, pending, feedback, toggle };
}
