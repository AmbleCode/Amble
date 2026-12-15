import { Text, View } from "react-native";
import type { BotSpecialistMemory } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { styles } from "./styles";
import { useBotsKnowledgeText } from "./strings";

/**
 * A revision-checked save or remove lost a race. Say what changed, what is kept (the person's text,
 * always) and the next steps; never overwrite silently and never replace the person's text.
 */
export function MemoryConflict({
  action,
  current,
  ownsDraft,
  busy,
  onKeepMine,
  onSaveAsNew,
  onDismiss,
}: {
  action: "save_memory" | "delete_memory";
  /** The memory as it is saved now, or null when it no longer exists. */
  current: BotSpecialistMemory | null;
  /** The form currently holds this memory, so its text can be kept or saved as a new one. */
  ownsDraft: boolean;
  busy: boolean;
  onKeepMine(): void;
  onSaveAsNew(): void;
  onDismiss(): void;
}) {
  const k = useBotsKnowledgeText();
  const gone = !current || current.deleted;
  const remove = action === "delete_memory";
  return (
    <View style={styles.notice} accessibilityRole="alert" testID="memory-conflict">
      <Text style={styles.text}>{remove ? k("conflictRemoveTitle") : k("conflictTitle")}</Text>
      {busy ? (
        <Text style={styles.muted}>{k("conflictChecking")}</Text>
      ) : (
        <>
          <Text style={styles.muted}>
            {gone
              ? k(remove ? "conflictRemoveGone" : "conflictGone")
              : k(remove ? "conflictRemoveBody" : "conflictBody", { revision: current.revision })}
          </Text>
          {!remove && !gone && (
            <>
              <Text style={styles.muted}>{k("conflictSavedNow")}</Text>
              <Text selectable style={styles.text}>
                {current.title}
              </Text>
              <Text selectable numberOfLines={6} style={styles.text}>
                {current.text}
              </Text>
            </>
          )}
          <View style={styles.row}>
            {!remove && !gone && ownsDraft && (
              <Button onPress={onKeepMine}>{k("conflictKeepMine")}</Button>
            )}
            {!remove && ownsDraft && (
              <Button variant="outline" onPress={onSaveAsNew}>
                {k("conflictSaveAsNew")}
              </Button>
            )}
            <Button variant="ghost" onPress={onDismiss}>
              {remove ? k("conflictReview") : k("conflictDismiss")}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
