// The order the Bots list shows: the person's pins and this device's own order over the host's.
/**
 * Bots in the order this device shows them: pinned ones first, in the order they were pinned, then
 * the device's own order (`order`, the order a person dragged them into), then any the device does
 * not know yet, in the host's order.
 */
export function orderBots<T extends { id: string }>(
  bots: readonly T[],
  pinned: readonly string[],
  order: readonly string[],
): T[] {
  const place = (ids: readonly string[], id: string) => {
    const index = ids.indexOf(id);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  return bots
    .map((bot, index) => ({ bot, index }))
    .sort(
      (a, b) =>
        place(pinned, a.bot.id) - place(pinned, b.bot.id) ||
        place(order, a.bot.id) - place(order, b.bot.id) ||
        a.index - b.index,
    )
    .map(({ bot }) => bot);
}
