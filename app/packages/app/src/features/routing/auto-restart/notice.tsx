import { useCallback, useSyncExternalStore, type ReactElement } from "react";
import { Text, View } from "react-native";
import type { createHostBackgroundWorkModel } from "@/background-work";
import { Button } from "@/components/ui/button";
import { composerPillStyles } from "@/composer/pill-styles";
import { autoRestartText, findAutoRestart } from "./model";

/**
 * The chat's pending automatic continuation, above the message box, with Cancel. Cancel stops the
 * host's one-time schedule through the existing background-work Stop.
 */
export function AutoRestartNotice({
  model,
}: {
  model: ReturnType<typeof createHostBackgroundWorkModel>;
}): ReactElement | null {
  const { items, status, stops } = useSyncExternalStore(
    model.subscribe,
    model.getSnapshot,
    model.getSnapshot,
  );
  const item = findAutoRestart(items);
  const cancel = useCallback(() => {
    if (item) void model.stopItem(item);
  }, [model, item]);
  if (!item) return null;
  const text = autoRestartText(item.description);
  const stop = stops?.[item.stopToken ?? ""]?.status;
  let action = "Cancel";
  if (stop === "pending") action = "Cancelling...";
  else if (stop === "error") action = "Could not cancel. Retry";
  return (
    <View style={composerPillStyles.body} testID="auto-restart-notice">
      <Text style={composerPillStyles.label} numberOfLines={2} accessibilityLiveRegion="polite">
        {text}
      </Text>
      {item.canStop && status === "ready" ? (
        <Button
          variant="ghost"
          size="sm"
          accessibilityLabel={`Cancel automatic restart. ${text}`}
          testID="auto-restart-cancel"
          disabled={stop === "pending"}
          onPress={cancel}
        >
          {action}
        </Button>
      ) : null}
    </View>
  );
}
