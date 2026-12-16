import { create } from "zustand";
import type { MessagePayload } from "../types";
import { parseShellCommandText } from "./parse";

/** A typed `!command` waiting for the person to choose Run or Send as message. */
export interface ShellOffer {
  command: string;
  payload: MessagePayload;
  queue: boolean;
}

const useShellOfferStore = create<{ offers: ReadonlyMap<string, ShellOffer> }>(() => ({
  offers: new Map(),
}));

function chatKey(serverId: string, agentId: string): string {
  return JSON.stringify([serverId, agentId]);
}

/** Holds the text if it reads as a command. Nothing runs or sends until it is resolved. */
export function offerShellCommand(
  serverId: string,
  agentId: string,
  payload: MessagePayload,
  queue: boolean,
): boolean {
  const command = parseShellCommandText(payload.text);
  if (command === null) return false;
  useShellOfferStore.setState(({ offers }) => ({
    offers: new Map(offers).set(chatKey(serverId, agentId), { command, payload, queue }),
  }));
  return true;
}

export function readShellOffer(serverId: string, agentId: string): ShellOffer | null {
  return useShellOfferStore.getState().offers.get(chatKey(serverId, agentId)) ?? null;
}

/**
 * Takes the offer for one choice. It comes back only if the draft still says what the card
 * showed, so an edited draft is neither run nor sent from a stale card.
 */
export function takeShellOffer(
  serverId: string,
  agentId: string,
  currentText: string,
): ShellOffer | null {
  const offer = readShellOffer(serverId, agentId);
  if (!offer) return null;
  useShellOfferStore.setState(({ offers }) => {
    const next = new Map(offers);
    next.delete(chatKey(serverId, agentId));
    return { offers: next };
  });
  return offer.payload.text.trim() === currentText.trim() ? offer : null;
}

export function useShellOffer(serverId: string, agentId: string): ShellOffer | null {
  return useShellOfferStore(({ offers }) => offers.get(chatKey(serverId, agentId)) ?? null);
}
