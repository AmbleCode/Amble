import { useCallback, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import type { AppStreamClient } from "./browser-channel";
import { BuildDownloads } from "./build-downloads";

/** Composed only when the authenticated host reports this exact grant. */
export function SharedBuildDownloads({
  client,
  connectionId,
}: {
  client: AppStreamClient;
  connectionId: string;
}) {
  const [visible, setVisible] = useState(false);
  const toggle = useCallback(() => setVisible((value) => !value), []);
  const open = useCallback(
    (signal: AbortSignal) => client.openBuildDownloads(connectionId, signal),
    [client, connectionId],
  );
  return (
    <View>
      <Button size="sm" variant="outline" onPress={toggle}>
        Download build
      </Button>
      {visible ? <BuildDownloads key={connectionId} open={open} /> : null}
    </View>
  );
}
