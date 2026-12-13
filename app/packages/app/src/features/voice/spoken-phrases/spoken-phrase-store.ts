// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";

import {
  builtInEndPhrases,
  builtInStopPhrases,
  canonicalizedPhraseList,
} from "@getpaseo/protocol/voice-spoken-commands";

/**
 * The user's spoken Stop and End lists, kept on this device. A missing value follows the app
 * language's built-ins; an empty list turns that command off. The lists travel with each call
 * so the computer can carry a command out instead of sending the words to the agent.
 */
export const SPOKEN_PHRASES_STORAGE_KEY = "@amble:voice-spoken-phrases";

const StoredSpokenPhrasesSchema = z
  .object({
    stop: z.array(z.string().max(120)).max(40),
    end: z.array(z.string().max(120)).max(40),
  })
  .strict();

export type SpokenPhrases = z.infer<typeof StoredSpokenPhrasesSchema>;

export interface SpokenPhraseStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const defaultStorage: SpokenPhraseStorage = AsyncStorage;

/** The lists a call sends: the saved ones, else the app language's built-ins. */
export async function readSpokenPhrases(
  language: string | undefined,
  storage: SpokenPhraseStorage = defaultStorage,
): Promise<SpokenPhrases> {
  try {
    const raw = await storage.getItem(SPOKEN_PHRASES_STORAGE_KEY);
    if (raw) {
      const parsed = StoredSpokenPhrasesSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {return parsed.data;}
    }
  } catch {
    // A corrupt value falls back to the built-ins rather than leaving nothing to match.
  }
  return {
    stop: builtInStopPhrases(language),
    end: builtInEndPhrases(language),
  };
}

export async function writeSpokenPhrases(
  phrases: SpokenPhrases,
  storage: SpokenPhraseStorage = defaultStorage,
): Promise<SpokenPhrases> {
  const canonical = {
    stop: canonicalizedPhraseList(phrases.stop),
    end: canonicalizedPhraseList(phrases.end),
  };
  await storage.setItem(SPOKEN_PHRASES_STORAGE_KEY, JSON.stringify(canonical));
  return canonical;
}
