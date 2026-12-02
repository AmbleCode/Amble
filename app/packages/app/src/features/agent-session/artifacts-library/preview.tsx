import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  AgentArtifactPreview,
  type AgentArtifactItem,
} from "@/features/agent-session/agent-artifacts";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";
import type { ArtifactHost } from "./catalog";
import type { LibraryArtifact } from "./model";
import { resolveLibraryArtifact } from "./resolve";

export function LibraryArtifactPreview({
  host,
  entry,
  onClose,
}: {
  host: ArtifactHost;
  entry: LibraryArtifact;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<
    { status: "loading" | "error" } | { status: "ready"; artifact: AgentArtifactItem }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const header = useMemo(() => ({ title: entry.artifact.label }), [entry.artifact.label]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    void resolveLibraryArtifact(host, entry).then(
      (artifact) => {
        if (active) setState({ status: "ready", artifact });
        return undefined;
      },
      () => {
        if (active) setState({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [host, entry, attempt]);
  if (state.status === "ready")
    return (
      <AgentArtifactPreview serverId={entry.serverId} artifact={state.artifact} onClose={onClose} />
    );
  return (
    <AdaptiveModalSheet visible onClose={onClose} header={header}>
      <HostIdlePreview serverId={entry.serverId} identity={entry.key} onIdle={onClose}>
        <View style={styles.body}>
          <Text style={styles.text}>
            {t(
              state.status === "loading"
                ? "artifactsLibrary.opening"
                : "artifactsLibrary.unavailable",
            )}
          </Text>
          {state.status === "error" ? (
            <Button variant="outline" onPress={retry}>
              {t("artifactsLibrary.retry")}
            </Button>
          ) : null}
        </View>
      </HostIdlePreview>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { padding: theme.spacing[4], gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
