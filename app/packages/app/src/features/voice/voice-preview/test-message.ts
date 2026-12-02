import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { VOICE_PREVIEW_SAMPLE } from "./preview-plan";

/** The longest test message. A preview is a short sample, not a reading of a document. */
export const TEST_MESSAGE_MAX_LENGTH = 300;

export type TestMessageDraftResult =
  | { ok: true; /** Null means "use the default message". */ value: string | null }
  | { ok: false; error: "tooLong" };

/** Trim a draft; empty or whitespace-only means the default message. Too long is refused. */
export function parseTestMessageDraft(draft: string): TestMessageDraftResult {
  const trimmed = draft.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > TEST_MESSAGE_MAX_LENGTH) return { ok: false, error: "tooLong" };
  return { ok: true, value: trimmed };
}

/** What the preview speaks: the saved message, or the default when none is usable. */
export function resolveTestMessage(saved: string | null | undefined): string {
  const parsed = parseTestMessageDraft(saved ?? "");
  return parsed.ok && parsed.value !== null ? parsed.value : VOICE_PREVIEW_SAMPLE;
}

const PersistedTestMessageSchema = z.object({ message: z.string().nullable() });

interface TestMessageState {
  /** Null (also a missing value) uses the default. Kept on this device; nothing else sees it. */
  message: string | null;
  setMessage(message: string | null): void;
}

export const useVoiceTestMessageStore = create<TestMessageState>()(
  persist<TestMessageState, [], [], z.infer<typeof PersistedTestMessageSchema>>(
    (set) => ({
      message: null,
      setMessage: (message) => {
        const parsed = parseTestMessageDraft(message ?? "");
        if (parsed.ok) set({ message: parsed.value });
      },
    }),
    {
      name: "amble-voice-test-message",
      storage: createValidatedPersistStorage(AsyncStorage, PersistedTestMessageSchema),
      partialize: (state) => ({ message: state.message }),
    },
  ),
);

/** The message the preview speaks now. */
export function useVoiceTestMessage(): string {
  return resolveTestMessage(useVoiceTestMessageStore((state) => state.message));
}
