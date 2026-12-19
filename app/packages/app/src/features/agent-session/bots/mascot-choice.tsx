import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { dotsRepository } from "./device-store";
import type { Dot } from "./model";
import { createPortalContext } from "./portal-context";

const [MascotChoiceValue, useChoices] = createPortalContext<ReadonlyMap<string, string>>(new Map());

/**
 * Supplies each bot's saved icon to every mascot beneath it, so the sidebar, headers, pages and
 * settings all show the same look without each call site passing the bot.
 */
export function MascotChoiceProvider({
  dots,
  children,
}: {
  dots: readonly Pick<Dot, "id" | "mascot">[];
  children: ReactNode;
}) {
  const choices = useMemo(
    () => new Map(dots.flatMap((dot) => (dot.mascot ? [[dot.id, dot.mascot] as const] : []))),
    [dots],
  );
  return <MascotChoiceValue value={choices}>{children}</MascotChoiceValue>;
}

export function useMascotChoice(identity: string): string | undefined {
  const choices = useChoices();
  // Outside a provider (autocomplete, a workspace chat), read the Bot's saved icon from the
  // device store so every imported mascot still draws the look the person chose.
  const saved = useSyncExternalStore(
    dotsRepository.subscribe,
    () => dotsRepository.getSnapshot().data.dots.find((dot) => dot.id === identity)?.mascot,
    () => undefined,
  );
  return choices.get(identity) ?? saved;
}
