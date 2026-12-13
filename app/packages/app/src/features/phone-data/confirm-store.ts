import { create } from "zustand";
import type { PhoneDataPrompt } from "./executor";

export interface PendingPrompt extends PhoneDataPrompt {
  id: number;
  computer: string;
  answer(allowed: boolean): void;
}

interface ConfirmState {
  /** Oldest first. The card shows one at a time. */
  pending: PendingPrompt[];
}

export const usePhoneDataConfirmStore = create<ConfirmState>()(() => ({ pending: [] }));

let nextId = 0;

/** Waits for the person to answer on the card. An unanswered card counts as no. */
export function askOnPhone(prompt: PhoneDataPrompt, computer: string): Promise<boolean> {
  const remaining = prompt.expiresAt - Date.now();
  if (remaining <= 0) return Promise.resolve(false);
  let resolve: (allowed: boolean) => void = () => {};
  const answered = new Promise<boolean>((settle) => {
    resolve = settle;
  });
  const id = ++nextId;
  const answer = (allowed: boolean) => {
    const { pending } = usePhoneDataConfirmStore.getState();
    if (!pending.some((entry) => entry.id === id)) return;
    clearTimeout(timer);
    usePhoneDataConfirmStore.setState({ pending: pending.filter((entry) => entry.id !== id) });
    // A timer is late after the app was suspended, so the clock decides too.
    resolve(allowed && Date.now() < prompt.expiresAt);
  };
  const timer = setTimeout(() => answer(false), remaining);
  usePhoneDataConfirmStore.setState((state) => ({
    pending: [...state.pending, { ...prompt, id, computer, answer }],
  }));
  return answered;
}
