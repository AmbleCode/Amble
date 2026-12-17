// Connects the app's single floating live card to its desktop always-on-top window and keeps
// it up to date from the chat's stream. Adapted from Hermes Conduit (MIT, Copyright (c) 2026
// Hermes Conduit): ios/Conduit/Cards/FloatingLiveCardController.swift.
import { useEffect, useRef } from "react";
import { useSessionStore } from "@/stores/session-store";
import { getFloatingLiveCardBridge } from "./bridge";
import { buildFloatingOverlayState, floatingLiveCardController } from "./controller";
import { readFloatingLiveCardControl } from "./protocol";
import { latestMatchingGenerativeCardForAgent } from "./stream";
import { useFloatingLiveCardSnapshot } from "./use-controller";

/**
 * Mounted once in the normal app window. The floating card window itself never mounts this:
 * it only draws what main sends it.
 */
export function FloatingLiveCardHost(): null {
  const bridge = getFloatingLiveCardBridge();
  const snapshot = useFloatingLiveCardSnapshot();
  const opened = useRef(false);

  // Controls from the floating window: pause, expand, restore, close and drag snapping.
  useEffect(() => {
    if (!bridge || bridge.isOverlayWindow) return;
    return bridge.onControl((payload) => {
      const control = readFloatingLiveCardControl(payload);
      if (!control) return;
      switch (control.type) {
        case "ready": {
          const current = buildFloatingOverlayState(floatingLiveCardController.getSnapshot());
          if (current) bridge.sendState(current);
          return;
        }
        case "pause":
          floatingLiveCardController.setPaused(true);
          return;
        case "resume":
          floatingLiveCardController.setPaused(false);
          return;
        case "toggle-pause":
          floatingLiveCardController.togglePause();
          return;
        case "expand":
          floatingLiveCardController.setExpanded(true);
          return;
        case "collapse":
          floatingLiveCardController.setExpanded(false);
          return;
        case "toggle-expand":
          floatingLiveCardController.toggleExpanded();
          return;
        case "corner":
          floatingLiveCardController.setCorner(control.corner);
          return;
        case "restore":
        case "close":
        case "closed":
          floatingLiveCardController.dismiss();
          return;
      }
    });
  }, [bridge]);

  // Open, update or close the desktop window with the card's snapshot.
  useEffect(() => {
    if (!bridge || bridge.isOverlayWindow) return;
    const overlay = buildFloatingOverlayState(snapshot);
    if (overlay) {
      if (!opened.current) {
        opened.current = true;
        void (async () => {
          try {
            await bridge.open(overlay);
            if (!opened.current) return;
            const current = buildFloatingOverlayState(floatingLiveCardController.getSnapshot());
            if (current) bridge.sendState(current);
          } catch {
            opened.current = false;
          }
        })();
      } else {
        bridge.sendState(overlay);
      }
    } else if (opened.current) {
      opened.current = false;
      void bridge.close().catch(() => {});
    }
  }, [bridge, snapshot]);

  // Follow the source chat's stream and update the floating card when a newer version of the
  // same live card appears. Other chats never match.
  useEffect(() => {
    if (bridge?.isOverlayWindow) return;
    const sync = () => {
      const current = floatingLiveCardController.getSnapshot();
      if (!current.active) return;
      const { source, identity } = current.active;
      const session = useSessionStore.getState().sessions[source.serverId];
      const match = latestMatchingGenerativeCardForAgent(session, source.agentId, identity);
      if (match) floatingLiveCardController.updateIfMatching(source, match.result);
    };
    sync();
    return useSessionStore.subscribe(sync);
  }, [bridge]);

  // Wake the throttle when a coalesced update is due.
  useEffect(() => {
    if (snapshot.dueAt === null) return;
    const delay = Math.max(0, snapshot.dueAt - Date.now());
    const timer = setTimeout(() => {
      floatingLiveCardController.advanceDue();
    }, delay + 5);
    return () => clearTimeout(timer);
  }, [snapshot.dueAt, snapshot.revision]);

  return null;
}
