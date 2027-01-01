import { z } from "zod";

/** Off by default. The person turns it on in Settings on this computer. */
export interface ScreenAskSettings {
  enabled: boolean;
  shortcut: ScreenAskShortcut;
  /** App names to black out and never read, beside the built-in list. */
  excludedApps: string[];
  /** The last model chosen in the ask window. */
  provider: string | null;
  model: string | null;
  /** Reasoning effort for that model; null is the model's own default. */
  thinkingOptionId: string | null;
}

export const SCREEN_ASK_SHORTCUTS = [
  "CommandOrControl+Shift+Space",
  "CommandOrControl+Shift+1",
  "Alt+Shift+Space",
] as const;
export type ScreenAskShortcut = (typeof SCREEN_ASK_SHORTCUTS)[number];

export const DEFAULT_SCREEN_ASK_SETTINGS: ScreenAskSettings = {
  enabled: false,
  shortcut: SCREEN_ASK_SHORTCUTS[0],
  excludedApps: [],
  provider: null,
  model: null,
  thinkingOptionId: null,
};

const shortcut = z.enum(SCREEN_ASK_SHORTCUTS);
const excludedApps = z.array(z.string().trim().min(1).max(100)).max(100);
const choice = z.string().min(1).max(200).nullable();

export const ScreenAskSettingsSchema = z
  .looseObject({
    // Anything unreadable falls back to off.
    enabled: z.boolean().catch(false),
    shortcut: shortcut.catch(DEFAULT_SCREEN_ASK_SETTINGS.shortcut),
    excludedApps: excludedApps.catch([]),
    provider: choice.catch(null),
    model: choice.catch(null),
    thinkingOptionId: choice.catch(null),
  })
  .catch(() => ({ ...DEFAULT_SCREEN_ASK_SETTINGS, excludedApps: [] }));

const PatchSchema = z.object({
  enabled: z.boolean().optional().catch(undefined),
  shortcut: shortcut.optional().catch(undefined),
  excludedApps: excludedApps.optional().catch(undefined),
  provider: choice.optional().catch(undefined),
  model: choice.optional().catch(undefined),
  thinkingOptionId: choice.optional().catch(undefined),
});

export function coerceScreenAskPatch(input: unknown): Partial<ScreenAskSettings> {
  const parsed = PatchSchema.safeParse(input);
  if (!parsed.success) return {};
  return Object.fromEntries(
    Object.entries(parsed.data).filter(([, value]) => value !== undefined),
  ) as Partial<ScreenAskSettings>;
}
