// Home in the new Bots layout (`DESIGN.md` §2, §5): the message box with its Bot selector, then
// Needs you, opened with the Bots that wait on the person. The message box is the current layout's
// own (nothing is chosen for the person, `@Name` also chooses, Continue opens the Bot's chat with
// the message ready and sends nothing). Needs you is the shared screen the Needs you tab shows, so
// everything is answered there, through the same checks; Home only reads what waits.
import { ArrowLeft } from "lucide-react-native";
import { useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { HomeStart } from "../bots-overview/home-start";
import { Text } from "../kit/components";
import { buttonGlyph } from "../kit/components/icon";
import { botsColor } from "../kit/tokens";
import { DotMascot } from "../mascot";
import { BotMentionProvider } from "../mentions";
import type { BotMentionRouter } from "../mentions/context";
import type { DotsData } from "../model";
import { inboxByBot } from "../seams/api/attention";
import { queries } from "../seams/queries";
import { useLoad } from "../upstream/base/mobile/src/use-load";

const BACK = buttonGlyph(ArrowLeft);
/** Home is a reading surface: it sits in the 720 column (`DESIGN.md` §3 Widths). */
const HOME_MAX_WIDTH = 720;

/** The project each Bot belongs to, by Bot id, shown beside its name in the Bot selector. */
export function botGroupsOf(projects: DotsData["projects"]): ReadonlyMap<string, string> {
  const groups = new Map<string, string>();
  for (const project of projects ?? []) {
    const name = project.name.trim();
    if (!name) continue;
    for (const id of project.dotIds) if (!groups.has(id)) groups.set(id, name);
  }
  return groups;
}

/**
 * The message box and its Bot selector. Continue hands the message to `continueTo`, which opens
 * that Bot's chat with it ready; nothing is sent from here.
 */
export function HomeMessage({
  data,
  continueTo,
  newBot,
}: {
  data: DotsData;
  continueTo(botId: string, text: string): void;
  newBot(): void;
}) {
  const bots = useMemo(() => data.dots.map((dot) => ({ id: dot.id, name: dot.name })), [data.dots]);
  const router = useMemo<BotMentionRouter>(() => ({ bots, route: continueTo }), [bots, continueTo]);
  const groups = useMemo(() => botGroupsOf(data.projects), [data.projects]);
  return (
    <BotMentionProvider router={router}>
      <HomeStart groups={groups} onNewBot={newBot} />
    </BotMentionProvider>
  );
}

/**
 * The Bots that wait on the person, most first, each with how many things it waits on. Pressing
 * one opens that Bot. It reads what the Needs you screen reads, so the two always agree; only
 * Bots kept on this device are listed, as only they can be opened here.
 */
export function WaitingBots({
  data,
  hostId,
  loading = false,
  showBot,
}: {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet: who waits is not known. */
  loading?: boolean;
  showBot(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const inbox = useLoad(queries.approvalInbox(), Boolean(hostId) && !loading);
  const rows = useMemo(() => {
    if (!inbox.data) return [];
    const names = new Map(data.dots.map((dot) => [dot.id, dot.name.trim() || t("Unnamed bot")]));
    return inboxByBot(inbox.data).flatMap((group) => {
      const name = names.get(group.botId);
      const count = group.approvals.length + group.questions.length;
      return name && count > 0 ? [{ botId: group.botId, name, count }] : [];
    });
  }, [data.dots, inbox.data, t]);
  if (rows.length === 0) return null;
  return (
    <View style={styles.waiting} testID="bots-next-home-waiting">
      {rows.map((row) => (
        <WaitingBot key={row.botId} {...row} open={showBot} />
      ))}
    </View>
  );
}

function WaitingBot({
  botId,
  name,
  count,
  open,
}: {
  botId: string;
  name: string;
  count: number;
  open(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const press = useCallback(() => open(botId), [botId, open]);
  const face = useMemo(() => <DotMascot identity={botId} size={20} />, [botId]);
  return (
    <Button
      size="sm"
      variant="outline"
      leftIcon={face}
      onPress={press}
      accessibilityLabel={t("Open {{name}}, {{count}} waiting for you", { name, count })}
      testID={`bots-next-home-waiting-${botId}`}
    >
      {`${name} · ${count > 99 ? "99+" : count}`}
    </Button>
  );
}

export interface BotsHomeProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading?: boolean;
  /** Opens a Bot beside its chat. */
  showBot(botId: string): void;
  continueTo(botId: string, text: string): void;
  newBot(): void;
  /** Goes back to the chat that was open; absent when none was. */
  onClose?: () => void;
  /** The Needs you screen, at the request Home was opened for. */
  needsYou: ReactNode;
}

/** Home in the chat's place: the message box, then Needs you with the Bots that wait. */
export function BotsHome({
  data,
  hostId,
  loading,
  showBot,
  continueTo,
  newBot,
  onClose,
  needsYou,
}: BotsHomeProps) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.root} testID="bots-next-home">
      {onClose ? (
        <View style={styles.bar}>
          <Button size="sm" variant="ghost" leftIcon={BACK} onPress={onClose}>
            {t("Back to chat")}
          </Button>
        </View>
      ) : null}
      <View style={styles.column}>
        <View style={styles.top}>
          <HomeMessage data={data} continueTo={continueTo} newBot={newBot} />
          <Text variant="heading" accessibilityRole="header">
            {t("Needs you")}
          </Text>
          <WaitingBots data={data} hostId={hostId} loading={loading} showBot={showBot} />
        </View>
        <View style={styles.fill} testID="bots-next-needs-you">
          {needsYou}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  column: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    maxWidth: HOME_MAX_WIDTH,
    alignSelf: "center",
  },
  top: {
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
  },
  waiting: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  fill: { flex: 1, minHeight: 0 },
}));
