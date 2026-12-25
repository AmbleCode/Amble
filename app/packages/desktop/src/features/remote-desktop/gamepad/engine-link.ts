import { createGamepadHostLink, type GamepadHostLink } from "./host-link.js";
import { createViGEmBackend, type ViGEmBackend } from "./vigem-injector.js";

/**
 * The gamepad link for one desktop stream host, or undefined where it cannot exist.
 *
 * Windows with native input only. Even there the link stays silent until a viewer asks
 * and the ViGEmBus driver plus a ViGEmClient.dll answer a probe, so a host without them
 * shows no trace of the feature.
 */
export function createGamepadHostForEngine(options: {
  platform: NodeJS.Platform;
  nativeInputAllowed: boolean;
  backend?: ViGEmBackend | undefined;
  authorized(sessionId: string): boolean;
}): GamepadHostLink | undefined {
  if (!options.nativeInputAllowed || options.platform !== "win32") return undefined;
  const backend = options.backend ?? createViGEmBackend();
  return createGamepadHostLink({
    available: () => backend.available(),
    createInjector: () => backend.createInjector(),
    authorized: options.authorized,
    rumble: backend.rumble,
  });
}

/** The engine option, present only when there is a link, so an absent link changes nothing. */
export function engineGamepadOption(
  gamepad: GamepadHostLink | undefined,
): { gamepad: GamepadHostLink } | Record<string, never> {
  return gamepad ? { gamepad } : {};
}

export function closeGamepad(gamepad: GamepadHostLink | undefined): void {
  gamepad?.close();
}
