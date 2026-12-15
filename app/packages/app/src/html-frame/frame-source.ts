import { useEffect, useState, type RefObject } from "react";
import { getDesktopHost } from "@/desktop/host";
import type { HtmlFrameProps } from "./types";

export type FrameSource = { src?: string; srcDoc?: string };

/**
 * Where an HtmlFrame's document is loaded from. A browser and a development build run it from
 * `srcdoc`. The packaged desktop app's content policy would refuse its scripts there, so the
 * document is served from the desktop's isolated frame address, which has no network: `csp`
 * domains a plugin asked for do not apply there, and that is reported. Null while registering.
 */
export function useFrameSource(
  document: string | null,
  callbacks: RefObject<HtmlFrameProps>,
): FrameSource | null {
  const bridge = getDesktopHost()?.isolatedFrame;
  const [registered, setRegistered] = useState<{ document: string; source: FrameSource } | null>(
    null,
  );

  useEffect(() => {
    if (!bridge || document === null) return;
    let url: string | null = null;
    let stale = false;
    bridge.create(document).then(
      (created) => {
        url = created;
        if (stale) {
          if (created) void bridge.release(created);
          return;
        }
        const csp = callbacks.current?.csp;
        for (const list of ["resourceDomains", "connectDomains"] as const) {
          if (created && csp?.[list]?.length) {
            callbacks.current?.onError?.({
              type: "csp",
              list,
              message: `${list}: not applied, the desktop app's frame has no network`,
            });
          }
        }
        setRegistered({ document, source: created ? { src: created } : { srcDoc: document } });
      },
      (error: unknown) => {
        if (stale) return;
        callbacks.current?.onError?.({ type: "script", message: String(error) });
      },
    );
    return () => {
      stale = true;
      if (url) void bridge.release(url);
      setRegistered(null);
    };
  }, [bridge, document, callbacks]);

  if (document === null) return null;
  if (!bridge) return { srcDoc: document };
  return registered?.document === document ? registered.source : null;
}
