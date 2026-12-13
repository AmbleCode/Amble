import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { BotFace } from "./bot-face";
import { Text } from "./text";

/** The Bot a conversation is with, at the top of it: its face, its name and what it does. */
export function BotIntro({ seed, name, about }: { seed: string; name: string; about?: string }) {
  return (
    <View style={styles.root}>
      <BotFace seed={seed} name={name} size={68} />
      <View style={styles.text}>
        <Text variant="title" numberOfLines={2}>
          {name}
        </Text>
        {about ? <Text tone="muted">{about}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    paddingTop: theme.spacing[2],
    paddingBottom: theme.spacing[4],
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
}));
