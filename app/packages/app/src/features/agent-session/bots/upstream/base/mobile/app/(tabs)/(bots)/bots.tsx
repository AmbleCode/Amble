import { router, Stack } from "@/features/agent-session/bots/kit/compat/expo-router";
import { View } from "@/features/agent-session/bots/kit/compat/react-native";
import { authClient } from "../../../src/auth";
import {
  BotGroup,
  BotTile,
  useBotListEntries,
  EmptyState,
  Notice,
  Refresh,
  Screen,
  ScreenList,
} from "../../../src/components";
import { tabRoot } from "../../../src/header";
import { IconPlus, IconRobot } from "../../../src/icons";
import { queries } from "../../../src/queries";
import { useLoad } from "../../../src/use-load";
import { usePull } from "../../../src/use-pull";

/** Your Bots: every Bot this person can use, a row each, each opening its page. A new Bot is the + in the header. */
export default function Bots() {
  const { data: session } = authClient.useSession();
  const bots = useLoad(queries.bots(), Boolean(session));
  const pull = usePull(bots.refresh);
  const listed = (bots.data ?? []).filter((bot) => !bot.hidden);
  const entries = useBotListEntries(listed);
  const tile = (bot: (typeof listed)[number]) => (
    <BotTile
      name={bot.name}
      seed={bot.avatarSeed || bot.id}
      title={bot.title}
      onPress={() => router.push({ pathname: "/bot", params: { botId: bot.id } })}
    />
  );
  return (
    <Screen>
      <Stack.Screen
        options={tabRoot("Bots", [
          {
            label: "New Bot",
            sf: "plus",
            icon: IconPlus,
            onPress: () => router.push("/new-bot"),
          },
        ])}
      />
      <ScreenList
        className="flex-1"
        data={entries}
        keyExtractor={(entry) => entry.key}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="pt-5 pb-6"
        refreshControl={
          <Refresh refreshing={pull.refreshing} onRefresh={pull.onRefresh} />
        }
        ListHeaderComponent={
          bots.error ? (
            <View className="px-4 pb-2">
              <Notice message={bots.error} />
            </View>
          ) : undefined
        }
        renderItem={({ item: entry }) =>
          entry.kind === "heading" ? (
            <>{entry.node}</>
          ) : entry.kind === "group" ? (
            <BotGroup entry={entry} renderBot={tile} />
          ) : (
            tile(entry.bot)
          )
        }
        ListEmptyComponent={
          bots.data ? (
            <EmptyState
              icon={IconRobot}
              title="No Bots yet"
              description="Make your first Bot with the + button."
            />
          ) : undefined
        }
      />
    </Screen>
  );
}
