// What an installed extension adds under a Bot's start composer, in the new layout: its quick
// actions. One only fills the draft (never sends); a draft over 16,000 characters is refused and
// says so, and the person's current draft stays. It is the current layout's own extension slot.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Text } from "../kit/components";
import { useBotsStrings } from "../kit/strings";
import { ChordsQuickActions, useChordsBotScope } from "../extensions/index";
import type { Dot, DotChat } from "../model";

const DRAFT_LIMIT = 16000;

interface DraftRequest {
  key: string;
  text: string;
}

/**
 * The text a quick action puts in the start composer, as a request the composer applies once (as
 * Home's Continue does), merged with a request from the frame: the frame's wins while it is open.
 */
export function useQuickDraft(
  frameRequest: DraftRequest | undefined,
  frameApplied: ((key: string) => void) | undefined,
) {
  const [quick, setQuick] = useState<DraftRequest | null>(null);
  const [count, setCount] = useState(0);
  const fill = useCallback(
    (text: string) => {
      const next = count + 1;
      setCount(next);
      setQuick({ key: `quick:${next}`, text });
    },
    [count],
  );
  const applied = useCallback(
    (key: string) => {
      if (key.startsWith("quick:")) setQuick(null);
      else frameApplied?.(key);
    },
    [frameApplied],
  );
  return { request: frameRequest ?? quick ?? undefined, applied, fill };
}

export function BotQuickActions({
  dot,
  chats,
  fill,
}: {
  dot: Dot;
  chats: readonly DotChat[];
  fill(text: string): void;
}) {
  const { t } = useBotsStrings();
  const scope = useChordsBotScope(dot, chats);
  const [notice, setNotice] = useState("");
  const fillDraft = useCallback(
    (text: string) => {
      if (text.length > DRAFT_LIMIT) {
        setNotice(t("This draft exceeds 16,000 characters. CHORDS_EXTENSION_INVALID"));
        return;
      }
      setNotice("");
      fill(text);
    },
    [fill, t],
  );
  return (
    <View style={styles.root} testID="bots-next-quick-actions">
      <ChordsQuickActions scope={scope} fillDraft={fillDraft} style={styles.actions} />
      {notice ? (
        <Text accessibilityRole="alert" tone="muted">
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { paddingHorizontal: theme.spacing[3], paddingBottom: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
}));
