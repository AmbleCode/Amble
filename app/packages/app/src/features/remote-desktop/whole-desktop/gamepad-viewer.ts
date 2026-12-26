import {
  createGamepadController,
  type GamepadController,
  type GamepadLike,
} from "../remote-app/gamepad-controller";
import type { RemotePeer } from "../remote-app/signals";

/**
 * The gamepad controller for one desktop viewer session, or null when it cannot
 * exist: a session without the direct channel (view-only sessions never open
 * one), a peer that carries no gamepad messages (the phone page today), or a
 * runtime with no Gamepad API. In every such case nothing about input changes.
 * When it exists it only asks the host one question and sends nothing else
 * until the host answers it, the person turned the setting on, and the viewer
 * is focused and in control.
 */
export function createDesktopViewerGamepad(options: {
  peer: RemotePeer;
  directInput: boolean;
  /** The Settings toggle, read on every poll. */
  enabled: () => boolean;
  /** Focused, visible, live and controlling, read on every poll. */
  admitted: () => boolean;
  getGamepads?: () => ReadonlyArray<GamepadLike | null>;
}): GamepadController | null {
  const { peer } = options;
  if (!options.directInput || !peer.sendGamepad || !peer.setGamepadHandler) return null;
  const read =
    options.getGamepads ??
    (typeof navigator !== "undefined" && typeof navigator.getGamepads === "function"
      ? () => Array.from(navigator.getGamepads()) as ReadonlyArray<GamepadLike | null>
      : null);
  if (!read) return null;
  const sendGamepad = peer.sendGamepad.bind(peer);
  const controller = createGamepadController({
    send: sendGamepad,
    getGamepads: read,
    enabled: options.enabled,
    admitted: options.admitted,
  });
  peer.setGamepadHandler((message) => controller.handleHost(message));
  return controller;
}
