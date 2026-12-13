// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";

import { normalizeWakePhrase, wakePhraseIssue, type WakePhraseBinding } from "./wake-phrases.js";

/**
 * Wake phrases are device-local: they control local microphone listening and never become a
 * computer's configuration. Off until the user turns listening on.
 */
export const WAKE_SETTINGS_STORAGE_KEY = "@amble:voice-wake";

export const WakePhraseBindingSchema = z
  .object({
    botId: z.string().min(1),
    botName: z.string().min(1).max(80),
    phrase: z.string().min(1).max(60),
  })
  .strict();

export const WakeSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    bindings: z.array(WakePhraseBindingSchema).max(8).default([]),
  })
  .strict();

export type WakeSettings = z.infer<typeof WakeSettingsSchema>;

export const EMPTY_WAKE_SETTINGS: WakeSettings = { enabled: false, bindings: [] };

/** How this app reads and writes the settings; a test substitutes its own storage. */
export interface WakeSettingsStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const defaultStorage: WakeSettingsStorage = AsyncStorage;

export async function readWakeSettings(
  storage: WakeSettingsStorage = defaultStorage,
): Promise<WakeSettings> {
  try {
    const raw = await storage.getItem(WAKE_SETTINGS_STORAGE_KEY);
    if (!raw) return EMPTY_WAKE_SETTINGS;
    const parsed = WakeSettingsSchema.safeParse(JSON.parse(raw));
    // A stored phrase that is no longer usable (a one-word phrase, a duplicate) is dropped
    // rather than allowed to fire on ordinary speech.
    if (!parsed.success) return EMPTY_WAKE_SETTINGS;
    const bindings: WakePhraseBinding[] = [];
    for (const binding of parsed.data.bindings) {
      if (wakePhraseIssue(binding.phrase, bindings) !== null) continue;
      bindings.push(binding);
    }
    return { enabled: parsed.data.enabled, bindings };
  } catch {
    return EMPTY_WAKE_SETTINGS;
  }
}

export async function writeWakeSettings(
  settings: WakeSettings,
  storage: WakeSettingsStorage = defaultStorage,
): Promise<WakeSettings> {
  const parsed = WakeSettingsSchema.parse(settings);
  await storage.setItem(WAKE_SETTINGS_STORAGE_KEY, JSON.stringify(parsed));
  return parsed;
}

/** Adds or replaces the phrase bound to one Bot, keeping the other Bots' phrases. */
export async function saveWakePhrase(
  binding: WakePhraseBinding,
  storage: WakeSettingsStorage = defaultStorage,
): Promise<{ settings: WakeSettings; issue: "empty" | "too_short" | "duplicate" | null }> {
  const settings = await readWakeSettings(storage);
  const others = settings.bindings.filter(
    (existing) => existing.botId !== binding.botId,
  );
  const issue = wakePhraseIssue(binding.phrase, others);
  if (issue) return { settings, issue };
  const next: WakeSettings = {
    ...settings,
    bindings: [
      ...others,
      {
        botId: binding.botId,
        botName: binding.botName,
        phrase: normalizeWakePhrase(binding.phrase),
      },
    ],
  };
  return { settings: await writeWakeSettings(next, storage), issue: null };
}

export async function removeWakePhrase(
  botId: string,
  storage: WakeSettingsStorage = defaultStorage,
): Promise<WakeSettings> {
  const settings = await readWakeSettings(storage);
  return writeWakeSettings(
    { ...settings, bindings: settings.bindings.filter((binding) => binding.botId !== botId) },
    storage,
  );
}

export async function setWakeListeningEnabled(
  enabled: boolean,
  storage: WakeSettingsStorage = defaultStorage,
): Promise<WakeSettings> {
  const settings = await readWakeSettings(storage);
  return writeWakeSettings({ ...settings, enabled }, storage);
}
