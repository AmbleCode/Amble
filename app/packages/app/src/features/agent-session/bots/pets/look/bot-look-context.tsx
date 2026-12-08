import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  readBotLook,
  type DrawableBotLookId,
  resolveBotLookSource,
  type BotLookReading,
  type BotLookSource,
} from "./bot-look";
import { usePet } from "../use-pet";
import { createPortalContext } from "../../portal-context";
import type { LookPreference } from "./look-preference";

const UNSET = readBotLook(null);
const [BotLookValue, useLookReading] = createPortalContext<BotLookReading>(UNSET);

/**
 * Supplies the global look to every mascot beneath it. `value` is the saved id exactly as stored (or
 * null); the provider only reads it. It has no way to write, so an id this build does not draw is
 * drawn as the default and stays as saved. Mounted at the Bots root beside `MascotChoiceProvider`.
 */
export function BotLookProvider({
  value = null,
  children,
}: {
  value?: string | null;
  children: ReactNode;
}) {
  const reading = useMemo(() => readBotLook(value), [value]);
  return <BotLookValue value={reading}>{children}</BotLookValue>;
}

const NO_PREFERENCE: LookPreference = { look: null, set: () => undefined };
const LookPreferenceContext = createContext<LookPreference>(NO_PREFERENCE);

/**
 * Mounts a `LookPreference` for the Bots surface: the look chooser reads and writes through
 * `useLookPreference`. Mascots read the look from `BotLookProvider` (the account provider mounts it);
 * this provider adds only the way to choose one.
 */
export function LookPreferenceProvider({
  preference,
  children,
}: {
  preference: LookPreference;
  children: ReactNode;
}) {
  return <LookPreferenceContext value={preference}>{children}</LookPreferenceContext>;
}

export function useLookPreference(): LookPreference {
  return useContext(LookPreferenceContext);
}

export function useBotLook(): BotLookReading {
  return useLookReading();
}

/** What `DotMascot` draws for a Bot under the active look. Callers never learn about looks. */
export function useBotLookSource(
  botId: string,
  choice: string | undefined,
  override?: DrawableBotLookId,
): BotLookSource {
  const reading = useBotLook();
  const look = override ?? reading.id;
  const pet = usePet(choice);
  return useMemo(
    () => resolveBotLookSource({ look, botId, choice, pet }),
    [look, botId, choice, pet],
  );
}
