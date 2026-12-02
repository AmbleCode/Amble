import { lazy, Suspense, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ReaderHeader, ReaderStatusView } from "@/features/file-previews/reader-chrome";
import { RetainedPanel } from "@/components/retained-panel";
const Viewer = lazy(() => import("./viewer"));
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a === b || (a.length === b.length && a.every((byte, index) => byte === b[index]));
}

export function ApplePreview({
  bytes,
  fileName,
  enabled = true,
}: {
  bytes: Uint8Array;
  fileName: string;
  enabled?: boolean;
}) {
  const loading = useMemo(
    () => (
      <View style={styles.state}>
        <ReaderHeader format={fileName.toLowerCase().endsWith(".key") ? "Keynote" : "Pages"} />
        <ReaderStatusView kind="loading" />
      </View>
    ),
    [fileName],
  );
  const [identity, setIdentity] = useState({ bytes, fileName, revision: 0, started: enabled });
  if (identity.fileName !== fileName || !sameBytes(identity.bytes, bytes))
    setIdentity({ bytes, fileName, revision: identity.revision + 1, started: enabled });
  else if (enabled && !identity.started) setIdentity({ ...identity, started: true });
  if (!identity.started) return null;
  return (
    <RetainedPanel active={enabled}>
      <Suspense fallback={loading}>
        <Viewer
          key={identity.revision}
          bytes={identity.bytes}
          fileName={identity.fileName}
          enabled={enabled}
        />
      </Suspense>
    </RetainedPanel>
  );
}
const styles = StyleSheet.create((theme) => ({
  state: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
}));
