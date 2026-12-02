import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { TerminalPane } from "@/components/terminal-pane";

/**
 * The app's own terminal renderer, embedded for the Bot's terminal (no second renderer, transport or
 * wire format). `typing` is whether this person holds the computer: the pane is watch-only
 * (`readOnly`) and does not claim the terminal's size until then.
 */
export function BotTerminalView(props: {
  serverId: string;
  workspaceDirectory: string;
  terminalId: string;
  typing: boolean;
  focused: boolean;
  label: string;
}) {
  return (
    <View
      style={styles.frame}
      accessible={false}
      aria-label={props.label}
      testID="song-computer-pane-terminal-view"
    >
      <TerminalPane
        serverId={props.serverId}
        cwd={props.workspaceDirectory}
        terminalId={props.terminalId}
        isWorkspaceFocused={props.focused}
        isPaneFocused={props.focused && props.typing}
        readOnly={!props.typing}
        onOpenFileExplorer={noop}
        onOpenWorkspaceFile={noop}
      />
    </View>
  );
}

function noop() {}

const styles = StyleSheet.create((theme) => ({
  frame: { height: 360, backgroundColor: theme.colors.surface0, overflow: "hidden" },
}));
