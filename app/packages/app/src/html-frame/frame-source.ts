import { useEffect, useState, type RefObject } from "react";
import { getDesktopHost } from "@/desktop/host";
import type { HtmlFrameProps } from "./types";

export interface FrameSource {
  src?: string;
  srcDoc?: string;
  /** Show the document in the desktop's isolated web view: its address, and the session to use. */
  webview?: { src: string; partition: string };
}

/**
 * Where an HtmlFrame's document is loaded from. A browser and a development build run it from
 * `srcdoc`. The packaged desktop app's content policy would refuse its scripts there, so the
 * document is shown in a separate web view of the desktop app, with a session, proxy and WebRTC
 * setting of its own. It makes no web requests unless the plugin declared `csp` domains; the
 * document's own policy then limits them to those. WebRTC is off either way. Null while registering.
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
    const csp = callbacks.current?.csp;
    const network = Boolean(csp?.resourceDomains?.length || csp?.connectDomains?.length);
    void (async () => {
      try {
        const created = await bridge.create(document, { network });
        url = created?.url ?? null;
        if (stale) {
          if (created) void bridge.release(created.url);
          return;
        }
        setRegistered({
          document,
          source: created
            ? { webview: { src: created.url, partition: created.partition } }
            : { srcDoc: document },
        });
      } catch (error) {
        if (!stale) callbacks.current?.onError?.({ type: "script", message: String(error) });
      }
    })();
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
