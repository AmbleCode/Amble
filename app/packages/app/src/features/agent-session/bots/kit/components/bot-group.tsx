import { Fragment, useCallback, type ReactElement } from "react";
import { View } from "react-native";
import { DraggableList, type DraggableRenderItemInfo } from "@/components/draggable-list";
import { useBotsStrings } from "../strings";
import { BotTileDrag, type BotListEntry } from "./bot-tile";

type Group<Bot> = Extract<BotListEntry<Bot>, { kind: "group" }>;

/**
 * A run of Bots in the list of Bots. When the frame lets them be reordered it is a sortable list
 * (a drag on the web, a long press on touch, and the keyboard); otherwise it is the Bots in a column.
 * `renderBot` draws one Bot's tile, so the shared list keeps drawing its own tiles.
 */
export function BotGroup<Bot extends { id: string; name?: string }>({
  entry,
  renderBot,
}: {
  entry: Group<Bot>;
  renderBot: (bot: Bot) => ReactElement;
}) {
  const { t } = useBotsStrings();
  const { reorder } = entry;
  const data = entry.bots as Bot[];
  const keyOf = useCallback((bot: Bot) => bot.id, []);
  const labelOf = useCallback(
    (bot: Bot) => t("Reorder {{name}}", { name: bot.name?.trim() || t("Unnamed bot") }),
    [t],
  );
  const drawn = useCallback(
    ({ item, drag }: DraggableRenderItemInfo<Bot>) => (
      <BotTileDrag.Provider value={drag}>{renderBot(item)}</BotTileDrag.Provider>
    ),
    [renderBot],
  );
  const dragEnd = useCallback((next: Bot[]) => reorder?.(next.map((bot) => bot.id)), [reorder]);
  if (!reorder || data.length < 2)
    return (
      <View>
        {data.map((bot) => (
          <Fragment key={bot.id}>{renderBot(bot)}</Fragment>
        ))}
      </View>
    );
  return (
    <DraggableList
      data={data}
      keyExtractor={keyOf}
      renderItem={drawn}
      getItemLabel={labelOf}
      onDragEnd={dragEnd}
      scrollEnabled={false}
      testID={`bots-group-${entry.key}`}
    />
  );
}
