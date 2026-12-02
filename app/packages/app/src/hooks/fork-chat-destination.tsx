import { createContext, useContext } from "react";

/**
 * A surface that owns conversations (a Bot's chat) provides this so "fork in a new tab"
 * lands in a new chat on that surface instead of opening a workspace tab. The draft and its
 * staged history attachment are already prepared when it is called.
 */
export type ForkChatDestination = (draftId: string) => void;

const ForkChatDestinationContext = createContext<ForkChatDestination | null>(null);

export const ForkChatDestinationProvider = ForkChatDestinationContext.Provider;

export function useForkChatDestination(): ForkChatDestination | null {
  return useContext(ForkChatDestinationContext);
}

/**
 * A surface whose chats must stay one running conversation (a Chords bot) provides `true` so
 * message-level Fork is not offered at all: a fork would create a second chat. Anything else
 * keeps the default of offering Fork.
 */
const ForkHiddenContext = createContext(false);

export const ForkHiddenProvider = ForkHiddenContext.Provider;

export function useForkHidden(): boolean {
  return useContext(ForkHiddenContext);
}

/** Fork is offered unless the pane is read-only or the surface keeps one running chat. */
export function useForkAllowed(readOnly: boolean): boolean {
  const hidden = useForkHidden();
  return !readOnly && !hidden;
}
