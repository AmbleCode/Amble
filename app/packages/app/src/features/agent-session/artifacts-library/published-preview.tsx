import { Suspense, lazy, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { loadArtifactDetail, type ArtifactsPorts } from "@/features/agent-session/artifacts";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";
import type { PublishedLibraryArtifact } from "./model";

// The viewer pulls the markdown renderer. Load it only when a published item opens.
const ArtifactDetail = lazy(loadArtifactDetail);

const SNAP_POINTS = ["88%"];

export function PublishedArtifactPreview({
  entry,
  ports,
  onChanged,
  onClose,
}: {
  entry: PublishedLibraryArtifact;
  ports: ArtifactsPorts;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const header = useMemo(
    () => ({ title: `${t("artifactsLibrary.published")} · ${entry.serverName}` }),
    [t, entry.serverName],
  );
  const fallback = useMemo(
    () => (
      <View style={styles.body}>
        <Text style={styles.text}>{t("artifactsLibrary.opening")}</Text>
      </View>
    ),
    [t],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={720}
      desktopHeight="85%"
      scrollable={false}
      snapPoints={SNAP_POINTS}
      testID="published-artifact-sheet"
    >
      <HostIdlePreview serverId={entry.serverId} identity={entry.key} onIdle={onClose}>
        <Suspense fallback={fallback}>
          <ArtifactDetail
            ports={ports}
            artifactId={entry.published.id}
            serverId={entry.serverId}
            onChanged={onChanged}
            onDeleted={onClose}
          />
        </Suspense>
      </HostIdlePreview>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { padding: theme.spacing[4] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
