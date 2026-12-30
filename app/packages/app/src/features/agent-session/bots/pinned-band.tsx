// The pinned Bots of the desktop's Bots list, as pictures above the rows.
// Based on kaishi00/hermes-conduit-desktop (MIT), src/renderer/src/components/BotsHome.tsx.
import { useCallback, useContext, useMemo } from "react";
import { Text, View } from "react-native";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { controlIconSize } from "@/components/ui/control-geometry";
import { MenuHint, MenuSeparator } from "@/components/ui/menu";
import type { Theme } from "@/styles/theme";
import { useBotsStrings } from "./kit/strings";
import { BotTileDetails } from "./kit/components/bot-tile";
import { DotMascot } from "./mascot";
import type { Dot } from "./model";
import { BotRosterMore } from "./roster-menu";
import { BotRosterActionsContext } from "./roster-menu/roster-context";
import { BotGridTile, type TileMenuProps } from "./bots-overview/tile";
import { tileSignal } from "./bots-overview/tile-model";

const FACE = 52;

const ThemedMore = withUnistyles(Ellipsis);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const moreIcon = <ThemedMore size={controlIconSize.sm} uniProps={foreground} />;

const REASONS = { needs_input: "approval", failed: "failed", running: "working" } as const;

function PinnedTile({
  dot,
  secondary,
  selected,
  unread,
  open,
}: {
  dot: Dot;
  /** What the row's second line would say. */
  secondary: string;
  selected: boolean;
  unread: boolean;
  open(botId: string): void;
}) {
  const { t } = useBotsStrings();
  // Named as its row would be, so a screen reader and the list's tools find it the same way.
  const { t: appText } = useTranslation();
  const detail = useContext(BotTileDetails)?.(dot.id);
  const actions = useContext(BotRosterActionsContext);
  const name = dot.name.trim() || t("Unnamed bot");
  const bucket = detail?.bucket;
  const reason = REASONS[bucket as keyof typeof REASONS] ?? "idle";
  const signal = tileSignal({ reason, status: { bucket: bucket ?? null, note: detail?.status } });
  const press = useCallback(() => open(dot.id), [open, dot.id]);
  const status = detail?.statusLabel;
  const label = [
    status
      ? appText("Open bot {{name}}. {{status}}", { name, status })
      : appText("Open bot {{name}}", { name }),
    unread ? t("Unread") : null,
  ]
    .filter(Boolean)
    .join(". ");
  // What a row writes under the name is read in the tile's menu.
  const header = useMemo(
    () => (
      <View testID={`bot-pinned-facts-${dot.id}`}>
        {[secondary, dot.identity?.trim()].map((line) =>
          line ? <MenuHint key={line}>{line}</MenuHint> : null,
        )}
        {detail?.extra ?? null}
        <MenuSeparator />
      </View>
    ),
    [dot, secondary, detail?.extra],
  );
  const menu = useCallback(
    (props: TileMenuProps) =>
      actions ? (
        <BotRosterMore dot={dot} actions={actions} header={header} icon={moreIcon} {...props} />
      ) : null,
    [actions, dot, header],
  );
  const face = useMemo(() => <DotMascot identity={dot.id} size={FACE} />, [dot.id]);
  return (
    <BotGridTile
      testID={`bot-board-pinned-${dot.id}`}
      pressTestID={`bot-board-bot-${dot.id}`}
      name={name}
      label={label}
      face={face}
      faceSize={FACE}
      signal={signal}
      unreadTestID={unread ? `bot-unread-${dot.id}` : null}
      selected={selected}
      cellStyle={styles.cell}
      onOpen={press}
      menu={menu}
    />
  );
}

export function PinnedBand({
  bots,
  selectedDotId,
  unreadBotIds,
  open,
}: {
  bots: readonly { dot: Dot; secondary: string }[];
  selectedDotId: string | null;
  unreadBotIds: ReadonlySet<string>;
  open(botId: string): void;
}) {
  const { t } = useBotsStrings();
  if (!bots.length) return null;
  return (
    <View testID="bot-board-pinned">
      <Text accessibilityRole="header" style={styles.heading}>
        {t("Pinned")}
      </Text>
      <View style={styles.grid}>
        {bots.map(({ dot, secondary }) => (
          <PinnedTile
            key={dot.id}
            dot={dot}
            secondary={secondary}
            selected={selectedDotId === dot.id}
            unread={unreadBotIds.has(dot.id)}
            open={open}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    paddingHorizontal: theme.spacing[2],
  },
  grid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
  cell: { width: "33.333%" },
}));
