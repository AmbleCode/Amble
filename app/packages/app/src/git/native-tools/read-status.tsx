import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import type { GitReadPagerState } from "./read-pager";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitReadStatus({
  state,
  retry,
}: {
  state: GitReadPagerState<unknown>;
  retry: () => void;
}) {
  const copy = useGitToolsCopy();
  if (state.load === "loaded") return null;
  const message = readStatusMessage(state);
  return (
    <View style={styles.stack} testID={`git-read-${state.load}`}>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {copy(message)}
      </Text>
      {state.load === "error" || state.load === "denied" ? (
        <Button size="sm" variant="outline" onPress={retry}>
          {copy("Retry")}
        </Button>
      ) : null}
    </View>
  );
}
function readStatusMessage(state: GitReadPagerState<unknown>) {
  if (state.load === "offline") return "Offline. Showing previously loaded repository details.";
  if (state.load === "denied")
    return "These repository details are not available with your access.";
  if (state.load === "unsupported")
    return "This computer does not support these repository details.";
  if (state.load === "error") return state.error ?? "Repository details could not be loaded.";
  return "Loading repository details…";
}
