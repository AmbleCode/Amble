import { Text, View } from "react-native";
import type {
  SongKnowledgeSnapshot,
  SongSpecialistMemory,
} from "@getpaseo/protocol/song-knowledge";
import { Button } from "@/components/ui/button";
import { styles } from "./styles";
import { useBotsKnowledgeText } from "./strings";

/**
 * Consent state for memory. Memory is off until the person turns it on, and the notice always says
 * which it is in words (never colour alone). Turning it on goes through the existing confirmation.
 */
export function MemoryConsent({
  snapshot,
  disabled,
  onTurnOn,
}: {
  snapshot: SongKnowledgeSnapshot | null;
  disabled: boolean;
  onTurnOn(): void;
}) {
  const k = useBotsKnowledgeText();
  if (!snapshot) return null;
  const on = !!snapshot.binding?.policy.memory;
  return (
    <View
      style={styles.notice}
      accessibilityRole={on ? undefined : "alert"}
      testID={on ? "memory-on-notice" : "memory-off-notice"}
    >
      <Text style={styles.text}>{on ? k("memoryOnTitle") : k("memoryOffTitle")}</Text>
      <Text style={styles.muted}>{on ? k("memoryOnDetail") : k("memoryOffDetail")}</Text>
      {!on && (
        <Button disabled={disabled} onPress={onTurnOn}>
          {k("memoryTurnOn")}
        </Button>
      )}
    </View>
  );
}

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
  current: SongSpecialistMemory | null;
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
