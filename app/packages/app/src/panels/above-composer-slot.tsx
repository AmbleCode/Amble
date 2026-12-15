import { createContext, useContext, type ReactNode } from "react";

/**
 * One optional place above the composer. Only a surface that supplies it (the Bots conversation)
 * draws anything there; ordinary chats never set it, so their layout is unchanged.
 */
const AboveComposerSlotContext = createContext<ReactNode>(null);

export const AboveComposerSlotProvider = AboveComposerSlotContext.Provider;

export function AboveComposerSlot() {
  return useContext(AboveComposerSlotContext);
}
