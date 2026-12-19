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

/**
 * The message box on the Bots home. The person chooses the Bot, from the button beside Continue or by
 * typing `@` in the box (both fill the same choice), and writes the message. Nothing picks a Bot for
 * them, and Continue stays off until a Bot is chosen and there is a message. Continue opens that Bot's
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
  // A typed `@mention` that did not resolve still needs a way to submit so the error can explain
  // why, while ordinary text with no Bot chosen keeps Continue off.
  const canValidateMention = !target && text.trimStart().startsWith("@");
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
      setProblem(mentionErrorMessage(resolution) ?? t("Choose a Bot, then write your message."));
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
      if ((target && message) || canValidateMention) submit();
    },
    [submit, target, message, canValidateMention],
  );
  if (!mentions) return null;
  const targetName = target ? target.name.trim() || t("Unnamed bot") : null;
  return (
    <View style={styles.root} testID="song-home-start">
      <Text accessibilityRole="header" style={styles.title}>
        {t("What should your Bots do?")}
      </Text>
      <View style={styles.box}>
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
          testID="song-home-input"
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
            disabled={(!target || !message) && !canValidateMention}
            testID="song-home-continue"
          >
            {t("Continue")}
          </Button>
        </View>
        <Text style={styles.note} testID="song-home-note">
          {targetName
            ? t("Opens {{name}}'s chat with this ready. Nothing is sent yet.", { name: targetName })
            : t("Choose a Bot, then write your message. Nothing is sent yet.")}
        </Text>
      </View>
      {suggestions.length > 0 ? (
        <MentionSuggestions bots={suggestions} pick={pickSuggestion} />
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.problem} testID="song-home-problem">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
  },
  box: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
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
  placeholder: { color: theme.colors.foregroundMuted },
  problem: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
