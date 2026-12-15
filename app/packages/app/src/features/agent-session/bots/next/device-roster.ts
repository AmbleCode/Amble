// The Bots this device pins to the top of the list and the ones it hides.
import { useMemo } from "react";
import { useFetchQuery } from "@/data/query";
import { queries } from "../seams/queries";
import { useHiddenBots } from "./hidden-bots";

export function useDeviceRoster(enabled: boolean) {
  const listed = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    ...queries.bots(),
    enabled,
  });
  const hidden = useHiddenBots(enabled);
  return useMemo(
    () => ({
      pinned: new Set((listed.data ?? []).filter((bot) => bot.pinned).map((bot) => bot.id)),
      hidden: new Set((hidden ?? []).map((bot) => bot.id)),
    }),
    [hidden, listed.data],
  );
}
