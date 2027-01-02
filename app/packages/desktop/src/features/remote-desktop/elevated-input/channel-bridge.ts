import {
  decodeElevatedBase64,
  elevatedFrameMessage,
  encodeElevatedMessage,
  type ElevatedViewerMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import {
  createElevatedInputRelay,
  type ElevatedInputRelay,
  type ElevatedInputRelayOptions,
} from "./relay.js";
import type { ElevatedDeviceLinks } from "./device-links.js";

/**
 * The host's end of the elevated messages on a session's direct input channel.
 *
 * It turns the channel's bounded messages into `ElevatedInputRelay` calls and
 * relay output back into messages. It holds no key and reads no frame. The
 * relay asks `isControlSession` before it opens and again for every frame, so
 * a view session, an ended session or a withdrawn lease reaches nothing.
 *
 * With no relay (a host that cannot offer this) the open request is answered
 * `unavailable` and every frame is dropped, so the viewer keeps ordinary input.
 */

export interface ElevatedHostLink {
  /** One message the session's viewer sent on the direct input channel. */
  message(sessionId: string, message: ElevatedViewerMessage, send: (text: string) => void): void;
  /** The session ended, lost control or lost its peer: nothing outlives it. */
  end(sessionId: string): void;
  /** The pairing was removed: drop what this computer granted that device. */
  forget?(deviceId: string): void;
  close(): void;
}

type State = "opening" | "open";

export function createElevatedHostLink(relay: ElevatedInputRelay | null): ElevatedHostLink {
  const states = new Map<string, State>();
  // The relay is keyed by device; each direct-input session is its own device here.
  const deviceOf = (sessionId: string) => `session:${sessionId}`;

  const safeSend = (send: (text: string) => void, text: string) => {
    try {
      send(text);
    } catch {
      // The channel is the caller's; a failed send just means the viewer is gone.
    }
  };

  return {
    message(sessionId, message, send) {
      if (message.type === "elevated-open") {
        if (!relay) {
          safeSend(
            send,
            encodeElevatedMessage({ type: "elevated-open-result", status: "unavailable" }),
          );
          return;
        }
        if (states.has(sessionId)) return;
        states.set(sessionId, "opening");
        const deviceId = deviceOf(sessionId);
        void relay
          .open({
            deviceId,
            sessionId,
            channel: {
              send: (frame) => safeSend(send, encodeElevatedMessage(elevatedFrameMessage(frame))),
              end: (reason) => {
                states.delete(sessionId);
                safeSend(send, encodeElevatedMessage({ type: "elevated-end", reason }));
              },
            },
          })
          .then((status) => {
            if (status === "opened") {
              // The session may have ended while the pipe connected.
              if (states.get(sessionId) === "opening") states.set(sessionId, "open");
              else relay.close(deviceId);
            } else {
              states.delete(sessionId);
            }
            safeSend(send, encodeElevatedMessage({ type: "elevated-open-result", status }));
            return status;
          })
          .catch(() => {
            states.delete(sessionId);
            safeSend(
              send,
              encodeElevatedMessage({ type: "elevated-open-result", status: "unavailable" }),
            );
          });
        return;
      }
      if (!relay || states.get(sessionId) !== "open") return;
      if (message.type === "elevated-close") {
        relay.close(deviceOf(sessionId));
        return;
      }
      const bytes = decodeElevatedBase64(message.frame);
      if (!bytes) {
        relay.close(deviceOf(sessionId), "malformed");
        return;
      }
      relay.fromViewer(deviceOf(sessionId), bytes);
    },
    end(sessionId) {
      states.delete(sessionId);
      relay?.closeSession(sessionId);
    },
    close() {
      states.clear();
      relay?.closeAll();
    },
  };
}

/**
 * The host's link with its own relay, built once per desktop stream host.
 * `authorized` is the engine's live-control check; the relay only connects to
 * the pipe when a viewer asks, so nothing here touches the service until then.
 */
export function createElevatedHostForEngine(options: {
  authorized(sessionId: string): boolean;
  relay?: Omit<ElevatedInputRelayOptions, "isControlSession">;
  /** The paired device that owns a session. */
  deviceOf?: (sessionId: string) => string | null;
  links?: ElevatedDeviceLinks;
}): ElevatedHostLink {
  const { deviceOf, links } = options;
  const link = createElevatedHostLink(
    createElevatedInputRelay({
      ...options.relay,
      isControlSession: options.authorized,
      onDeviceKey: (sessionId, key) => {
        const deviceId = deviceOf?.(sessionId);
        if (deviceId) void links?.remember(deviceId, key);
      },
    }),
  );
  if (!links) return link;
  void links.flush();
  return { ...link, forget: (deviceId) => void links.forget(deviceId) };
}
