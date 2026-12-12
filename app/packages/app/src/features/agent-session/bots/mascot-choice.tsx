import { useMemo, type ReactNode } from "react";
import type { Dot } from "./model";
import { createPortalContext } from "./portal-context";

const [MascotChoiceValue, useChoices] = createPortalContext<ReadonlyMap<string, string>>(new Map());

/**
 * Supplies each bot's saved icon to every mascot beneath it, so the sidebar, headers, pages and
 * settings all show the same character without each call site passing the bot.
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
  return useChoices().get(identity);
}
