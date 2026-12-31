// The "Move chat to another Bot" sheet, and the lines a move shows until its first message.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { BotFace, Text } from "../kit/components";
import type { Dot } from "../model";

/** With more Bots than this, the sheet offers a search. */
const SEARCH_FROM = 7;

export function BotMoveSheet({
  from,
  bots,
  onSelect,
  onClose,
}: {
  from: string;
  bots: readonly Dot[];
  onSelect(dot: Dot): void;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const header = useMemo(
    () => ({
      title: t("botsMoveChat.title"),
      ...(bots.length > SEARCH_FROM
        ? { search: { onChange: setQuery, placeholder: t("botsMoveChat.search") } }
        : {}),
    }),
    [bots.length, t],
  );
  const wanted = query.trim().toLocaleLowerCase();
  const shown = wanted ? bots.filter((dot) => dot.name.toLocaleLowerCase().includes(wanted)) : bots;
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={440}
      testID="bot-chat-move-sheet"
    >
      <View style={styles.sheet}>
        <Text tone="muted">{t("botsMoveChat.explain", { from })}</Text>
        {bots.length === 0 ? (
          <Text testID="bot-chat-move-none">{t("botsMoveChat.none")}</Text>
        ) : (
          <View style={styles.list}>
            {shown.map((dot) => (
              <BotRow key={dot.id} dot={dot} onSelect={onSelect} />
            ))}
          </View>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

function BotRow({ dot, onSelect }: { dot: Dot; onSelect(dot: Dot): void }) {
  const press = useCallback(() => onSelect(dot), [onSelect, dot]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={dot.name}
      onPress={press}
      style={styles.row}
      testID={`bot-chat-move-to-${dot.id}`}
    >
      <BotFace seed={dot.id} name={dot.name} size={32} />
      <View style={styles.name}>
        <Text numberOfLines={1}>{dot.name}</Text>
      </View>
    </PressHighlight>
  );
}

/** Shown in the other Bot's chat from the pick until its first message creates the chat. */
export function BotMoveNotice({ from, to, onStay }: { from: string; to: string; onStay(): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.noticeSlot}>
      <View style={styles.notice} testID="bot-chat-move-notice">
        <Text variant="heading">{t("botsMoveChat.noticeTitle", { to })}</Text>
        <Text tone="muted">{t("botsMoveChat.noticeSend", { to })}</Text>
        <Text tone="muted">{t("botsMoveChat.noticeKeeps", { from })}</Text>
        <View style={styles.actions}>
          <Button size="sm" variant="outline" onPress={onStay} testID="bot-chat-move-stay">
            {t("botsMoveChat.stay", { from })}
          </Button>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: { gap: theme.spacing[3] },
  list: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    minHeight: theme.spacing[12],
  },
  name: { flex: 1, minWidth: 0 },
  notice: {
    gap: theme.spacing[1],
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    padding: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  noticeSlot: { padding: theme.spacing[3] },
  actions: { flexDirection: "row", paddingTop: theme.spacing[1] },
}));
