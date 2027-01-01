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

/**
 * A surface whose chat can be handed to someone else (a Bot's chat moving to another Bot) provides
 * this, and the Fork menu offers it, also where forking into a second chat is hidden.
 */
export interface ForkMoveAction {
  label: string;
  onMove(): void;
}

const ForkMoveContext = createContext<ForkMoveAction | null>(null);

export const ForkMoveProvider = ForkMoveContext.Provider;

export function useForkMove(): ForkMoveAction | null {
  return useContext(ForkMoveContext);
}

/** Fork is offered unless the pane is read-only or the surface keeps one running chat. */
export function useForkAllowed(readOnly: boolean): boolean {
  const hidden = useForkHidden();
  return !readOnly && !hidden;
}
