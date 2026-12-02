import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import type { GitToolsState } from "./model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function GitToolsLoadState({
  state,
  refresh,
  canRefresh,
}: {
  state: GitToolsState;
  refresh: () => void;
  canRefresh: boolean;
}) {
  const copy = useGitToolsCopy();
  if (state.load === "unsupported")
    return (
      <Text style={[styles.muted, styles.stack]} testID="git-tools-unsupported">
        {copy(
          "This computer's Amble needs an update to use native Git tools. History, Worktrees and Pull request remain available.",
        )}
      </Text>
    );
  if (state.load === "denied")
    return (
      <View style={styles.stack} testID="git-tools-denied">
        <Text style={styles.muted}>
          {copy(
            "Access to this repository is denied. Check the selected computer's project access.",
          )}
        </Text>
        {canRefresh ? (
          <Button variant="outline" size="sm" onPress={refresh}>
            {copy("Retry")}
          </Button>
        ) : null}
      </View>
    );
  if (state.load === "offline")
    return (
      <Text style={[styles.muted, styles.stack]}>
        {copy("Offline.")}{" "}
        {copy(
          state.snapshot
            ? "Showing last loaded repository data."
            : "Connect to load repository data.",
        )}{" "}
        {copy("Repository operations are unavailable.")}
      </Text>
    );
  if (state.load === "loading")
    return (
      <Text style={[styles.muted, styles.stack]}>
        {copy(state.snapshot ? "Refreshing repository data…" : "Loading changes…")}
      </Text>
    );
  if (state.load === "error")
    return (
      <View style={styles.stack}>
        <Text style={styles.muted}>
          {copy("Repository data could not be loaded. Last loaded data may be stale.")}
        </Text>
        <Button variant="outline" size="sm" onPress={refresh}>
          {copy("Retry")}
        </Button>
      </View>
    );
  return null;
}
