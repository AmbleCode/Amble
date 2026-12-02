import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { Switch } from "@/components/ui/switch";
import { reviewLines, type ReviewHunk, type ReviewLine } from "./diff-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

function LineToggle({
  line,
  selected,
  enabled,
  toggle,
}: {
  line: ReviewLine;
  selected: boolean;
  enabled: boolean;
  toggle: (id: string) => void;
}) {
  const copy = useGitToolsCopy();
  const change = useCallback(() => {
    if (line.hostId) toggle(line.hostId);
  }, [line.hostId, toggle]);
  const keyDown = useCallback(
    (event: {
      nativeEvent: { key: string; repeat?: boolean };
      preventDefault: () => void;
      stopPropagation: () => void;
    }) => {
      if (event.nativeEvent.key !== " " && event.nativeEvent.key !== "Spacebar") return;
      event.preventDefault();
      event.stopPropagation();
      if (enabled && !event.nativeEvent.repeat) change();
    },
    [enabled, change],
  );
  const keyboardProps = useMemo(() => ({ onKeyDown: keyDown }), [keyDown]);
  if (!line.hostId) return <View style={styles.diffLineRow} />;
  return (
    <View {...keyboardProps}>
      <Switch
        value={selected}
        onValueChange={change}
        disabled={!enabled}
        style={styles.toggle}
        testID={`git-tools-line-${line.hostId}`}
        accessibilityLabel={copy("Select {{kind}} line {{line}}", {
          kind: copy(line.text.startsWith("+") ? "Added" : "Deleted"),
          line: line.lineNumber ?? "",
        })}
      />
    </View>
  );
}
export function GitHunkLines({
  hunk,
  selecting,
  selectedIds,
  enabled,
  toggle,
}: {
  hunk: ReviewHunk;
  selecting: boolean;
  selectedIds: readonly string[];
  enabled: boolean;
  toggle: (id: string) => void;
}) {
  const lines = useMemo(() => reviewLines(hunk), [hunk]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  return (
    <View style={styles.diffLines}>
      {selecting ? (
        <View>
          {lines.map((line) => (
            <LineToggle
              key={line.key}
              line={line}
              selected={!!line.hostId && selected.has(line.hostId)}
              enabled={enabled}
              toggle={toggle}
            />
          ))}
        </View>
      ) : null}
      <ScrollView horizontal style={styles.root}>
        <View>
          {lines.map((line) => (
            <View
              key={line.key}
              style={selecting && line.hostId ? styles.lineSelectionRow : styles.diffLineRow}
            >
              <Text
                selectable
                style={[
                  styles.mono,
                  line.text.startsWith("+") && styles.add,
                  line.text.startsWith("-") && styles.remove,
                ]}
              >
                {line.text || " "}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
