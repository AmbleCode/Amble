import { createContext } from "react";

/**
 * False around a chat the person reached with a key that moves between chats, so the composer that
 * appears leaves the keyboard where it is and the next press still moves.
 */
export const ComposerAutoFocusContext = createContext(true);
