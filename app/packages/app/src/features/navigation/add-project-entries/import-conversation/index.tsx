import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Download from "lucide-react-native/icons/download";
import { Button } from "@/components/ui/button";

/**
 * Amble's "Import a conversation" entry in Add project. Import is an app-level owner (the import
 * session sheet) that creates no project on the host, so it is offered whatever the host can do.
 */
export function ImportConversationEntry({
  onImport,
  onClose,
  disabled,
}: {
  onImport: () => void;
  onClose: () => void;
  disabled: boolean;
}) {
  const open = useCallback(() => {
    onImport();
    onClose();
  }, [onClose, onImport]);
  return (
    <View style={styles.entry}>
      <Button
        variant="ghost"
        leftIcon={Download}
        onPress={open}
        disabled={disabled}
        testID="add-project-flow-import-session"
      >
        Import a conversation
      </Button>
      <Text style={styles.description}>Continue work started in another agent tool</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  entry: {
    alignItems: "center",
    gap: theme.spacing[1],
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
