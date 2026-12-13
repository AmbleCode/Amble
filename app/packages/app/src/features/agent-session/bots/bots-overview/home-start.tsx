import { useCallback, useMemo, useRef, useState } from "react";
import {
  Text,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  MentionSuggestions,
  mentionErrorMessage,
  mentionQuery,
  resolveMention,
  suggestBots,
  useBotMentions,
  type MentionBot,
} from "../mentions";
import { BotSelector, type SelectorBot } from "./bot-selector";
import { hubStyles } from "./hub-styles";

/**
 * The message box on the Bots home. The person chooses the Bot, with the Bot button or by
 * typing `@` in the box (both fill the same choice), and writes the message. Nothing picks a Bot for
 * them, and Open chat (Continue on a phone) stays off until a Bot is chosen and there is a message. It
 * opens that Bot's
 * own composer with the message staged in it. Nothing is sent from here: the Bot's composer is where
 * it is reviewed and sent, with that Bot's model, computer and permissions. Outside a Bots workspace it
 * draws nothing.
 */
export function HomeStart({
  groups,
  onNewBot,
}: {
  /** The project each Bot belongs to, by Bot id, shown beside its name in the list. */
  groups?: ReadonlyMap<string, string>;
  onNewBot?(): void;
}) {
  const mentions = useBotMentions();
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const input = useRef<EditingTextInputHandle>(null);
  const [text, setText] = useState("");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const bots = useMemo(() => mentions?.bots ?? [], [mentions]);
  const selectorBots = useMemo<SelectorBot[]>(
    () => bots.map((bot) => ({ id: bot.id, name: bot.name, group: groups?.get(bot.id) ?? null })),
    [bots, groups],
  );
  const chosen = bots.find((bot) => bot.id === chosenId) ?? null;
  // A whole `@Name message` typed by hand names its Bot too, the same as picking from the list.
  const typed = useMemo(() => {
    if (chosen) return null;
    const resolution = resolveMention(text, bots);
    return resolution.kind === "routed" ? resolution : null;
  }, [chosen, text, bots]);
  const target = chosen ?? typed?.bot ?? null;
  const message = (typed ? typed.rest : text).trim();
  const suggestions = useMemo(() => {
    const query = mentionQuery(text);
    return query !== null ? suggestBots(query, bots) : [];
  }, [bots, text]);
  const change = useCallback((next: string) => {
    setText(next);
    setProblem(null);
  }, []);
  const choose = useCallback((id: string | null) => {
    setChosenId(id);
    setProblem(null);
  }, []);
  const pickSuggestion = useCallback((bot: MentionBot) => {
    // The `@` and what was typed after it were only a way to reach the list.
    input.current?.reset();
    setText("");
    setChosenId(bot.id);
    setProblem(null);
  }, []);
  const submit = useCallback(() => {
    if (!mentions) return;
    if (!target || !message) {
      const resolution = resolveMention(text, bots);
      setProblem(
        mentionErrorMessage(resolution) ??
          t("botsHome.chooseFirst", { defaultValue: "Choose a Bot, then write your message." }),
      );
      return;
    }
    mentions.route(target.id, message);
    input.current?.reset();
    setText("");
    setChosenId(null);
    setProblem(null);
  }, [mentions, target, message, text, bots, t]);
  const keyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      const native = event.nativeEvent as TextInputKeyPressEventData & { shiftKey?: boolean };
      if (native.key !== "Enter" || native.shiftKey) return;
      (event as { preventDefault?: () => void }).preventDefault?.();
      if (target && message) submit();
    },
    [submit, target, message],
  );
  if (!mentions) return null;
  const targetName = target ? target.name.trim() || t("Unnamed bot") : null;
  const mentionList =
    suggestions.length > 0 ? <MentionSuggestions bots={suggestions} pick={pickSuggestion} /> : null;
  const problemLine = problem ? (
    <Text accessibilityRole="alert" style={styles.problem} testID="bot-home-problem">
      {problem}
    </Text>
  ) : null;
  if (compact) {
    return (
      <View style={styles.phoneRoot} testID="bot-home-start">
        <Text accessibilityRole="header" style={styles.phoneTitle}>
          {t("What should your Bots do?")}
        </Text>
        <View style={styles.phoneBox}>
          <EditingTextInput
            ref={input}
            initialValue=""
            onChangeText={change}
            onKeyPress={keyPress}
            multiline
            placeholder={t("Ask anything. Type @ to choose a Bot")}
            placeholderTextColor={styles.placeholder.color}
            accessibilityLabel={t("Message for your Bots")}
            style={styles.input}
            testID="bot-home-input"
          />
          <View style={styles.actions}>
            <BotSelector
              bots={selectorBots}
              selectedId={chosen?.id ?? null}
              onSelect={choose}
              onNewBot={onNewBot}
            />
            <Button
              size="sm"
              onPress={submit}
              disabled={!target || !message}
              testID="bot-home-continue"
            >
              {t("Continue")}
            </Button>
          </View>
          <Text style={styles.note} testID="bot-home-note">
            {targetName
              ? t("Opens {{name}}'s chat with this ready. Nothing is sent yet.", {
                  name: targetName,
                })
              : t("Choose a Bot, then write your message. Nothing is sent yet.")}
          </Text>
        </View>
        {mentionList}
        {problemLine}
      </View>
    );
  }
  return (
    <View style={styles.root} testID="bot-home-start">
      <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
        {t("botsHome.title", { defaultValue: "Message a Bot" })}
      </Text>
      <View style={styles.box}>
        <View style={styles.to}>
          <Text style={styles.note}>{t("botsHome.to", { defaultValue: "To" })}</Text>
          <BotSelector
            bots={selectorBots}
            selectedId={target?.id ?? null}
            onSelect={choose}
            onNewBot={onNewBot}
          />
        </View>
        <EditingTextInput
          ref={input}
          initialValue=""
          onChangeText={change}
          onKeyPress={keyPress}
          multiline
          placeholder={t("botsHome.placeholder", { defaultValue: "Write a message…" })}
          placeholderTextColor={styles.placeholder.color}
          accessibilityLabel={t("botsHome.inputLabel", { defaultValue: "Message for your Bots" })}
          style={styles.input}
          testID="bot-home-input"
        />
        <View style={styles.actions}>
          <Text style={[styles.note, styles.draftNote]} testID="bot-home-note">
            {t("botsHome.draftNote", { defaultValue: "Your message opens as a draft." })}
          </Text>
          <Button
            variant="default"
            shape="round"
            size="sm"
            onPress={submit}
            disabled={!target || !message}
            testID="bot-home-continue"
          >
            {t("botsHome.openChat", { defaultValue: "Open chat" })}
          </Button>
        </View>
      </View>
      {mentionList}
      {problemLine}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2] },
  phoneRoot: { gap: theme.spacing[3] },
  phoneTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
  },
  phoneBox: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  box: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  to: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], minWidth: 0 },
  input: {
    minHeight: 48,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  draftNote: { flex: 1, minWidth: 0 },
  placeholder: { color: theme.colors.foregroundMuted },
  problem: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
