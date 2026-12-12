import type { KeyboardToolKeyEvent, KeyboardToolSender } from "./types";

export interface ViewerKeyboardInput {
  owner: object;
  generation: string;
  admitted: () => boolean;
  send: KeyboardToolSender;
}

/**
 * Binds the key bar and the Keyboard tools sheet to one viewer session's existing input route.
 * Nothing is queued for another generation or while the viewer would not accept input; false
 * tells the controller that nothing was sent, so it keeps what it still owes a release.
 */
export function createViewerKeyboardInput(input: {
  owner: object;
  generation: string;
  admitted: () => boolean;
  route: (event: KeyboardToolKeyEvent) => void;
}): ViewerKeyboardInput {
  return {
    owner: input.owner,
    generation: input.generation,
    admitted: input.admitted,
    send: (event, generation) => {
      if (generation !== input.generation || !input.admitted()) return false;
      input.route(event);
      return true;
    },
  };
}
