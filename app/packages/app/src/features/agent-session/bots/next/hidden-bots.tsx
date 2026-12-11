// The Bots hidden from the list on this device, at the foot of the Bots column, each with Show.
import { useQueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import { useCallback, useState } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Text } from "../kit/components/text";
import { listBots, unhideBot } from "../seams/api/bots";
import { KINDS } from "../seams/live";
import { ORGANIZATION_ID } from "../seams/principal";

/** The Bots this device hides, which the ordinary Bot list leaves out. */
export function useHiddenBots(enabled: boolean) {
  const listed = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    queryKey: [...KINDS.bots, "hidden"],
    queryFn: async () => (await listBots(ORGANIZATION_ID, { hidden: true })).bots,
    enabled,
  });
  return enabled ? listed.data : undefined;
}

function HiddenBot({ id, name, onShow }: { id: string; name: string; onShow(id: string): void }) {
  const { t } = useBotsStrings();
  const show = useCallback(() => onShow(id), [id, onShow]);
  return (
    <View style={styles.row}>
      <Text numberOfLines={1} style={styles.name}>
        {name || t("Unnamed bot")}
      </Text>
      <Button variant="ghost" size="sm" onPress={show} testID={`bots-next-unhide-${id}`}>
        {t("Show")}
      </Button>
    </View>
  );
}

export function HiddenBots({
  enabled,
  notify,
}: {
  enabled: boolean;
  notify(message: string): void;
}) {
  const { t } = useBotsStrings();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const hidden = useHiddenBots(enabled);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const show = useCallback(
    (id: string) =>
      void unhideBot(ORGANIZATION_ID, id).then(
        () => client.invalidateQueries({ queryKey: KINDS.bots }),
        () => notify(t("Could not show this Bot on this device. DOTS_ROSTER_UNSAVED")),
      ),
    [client, notify, t],
  );
  const bots = hidden ?? [];
  if (!bots.length) return null;
  return (
    <View style={styles.root}>
      <Button variant="ghost" size="sm" onPress={toggle} testID="bots-next-hidden">
        {t("Hidden Bots ({{count}})", { count: bots.length })}
      </Button>
      {open
        ? bots.map((bot) => <HiddenBot key={bot.id} id={bot.id} name={bot.name} onShow={show} />)
        : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { alignSelf: "stretch", gap: theme.spacing[1] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[3],
  },
  name: { flex: 1, minWidth: 0 },
}));
