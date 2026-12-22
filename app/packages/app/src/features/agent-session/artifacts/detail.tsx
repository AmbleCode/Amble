import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { Artifact, ArtifactsAction, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ArtifactActions, type ArtifactActionName } from "./actions";
import { sendArtifactsAction, type ArtifactsPorts } from "./client";
import { mergeVersions } from "./model";
import { ArtifactComment } from "./comment";
import { ArtifactViewer } from "./viewer";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

export interface ArtifactDetailProps {
  ports: ArtifactsPorts;
  artifactId: string;
  /** The computer holding it. With it, a comment can be handed to a Bot there. */
  serverId?: string;
  /** The computer's store changed, or may have: the list should read it again. */
  onChanged(): void;
  onDeleted(): void;
}

interface OpenArtifact {
  artifact: Artifact;
  versions: readonly ArtifactVersion[];
  versionId: string;
}

/** One published item: its versions, content, archive, restore and delete. Owns no route. */
export function ArtifactDetail({
  ports,
  artifactId,
  serverId,
  onChanged,
  onDeleted,
}: ArtifactDetailProps) {
  const { t } = useTranslation();
  const [isReading, setIsReading] = useState(false);
  const [open, setOpen] = useState<OpenArtifact | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState<ArtifactActionName | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const reading = useRef(0);
  const requested = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const read = useCallback(
    async (versionId?: string) => {
      const attempt = ++reading.current;
      requested.current = versionId;
      setOpenError(null);
      setIsReading(true);
      const result = await sendArtifactsAction(ports, {
        op: "get",
        artifactId,
        ...(versionId === undefined ? {} : { versionId }),
      });
      if (!mounted.current || attempt !== reading.current) return;
      setIsReading(false);
      if (result?.kind === "error" && result.code === "ARTIFACTS_NOT_FOUND") {
        setOpen(null);
        setOpenError(null);
        setUnavailable(true);
        return;
      }
      if (result?.kind !== "artifact") {
        setOpenError(
          result?.kind === "error" ? result.message : t("artifactsLibrary.publishedOpenFailed"),
        );
        return;
      }
      setUnavailable(false);
      setOpen((previous) => ({
        artifact: result.artifact,
        // The host sends the stored version list; an older host sends only the one.
        versions: result.versions?.length
          ? result.versions
          : mergeVersions(previous?.versions ?? [], result.version),
        versionId: result.version.id,
      }));
    },
    [ports, artifactId, t],
  );
  useEffect(() => {
    void read();
  }, [read]);
  const retry = useCallback(() => void read(requested.current), [read]);
  const selectVersion = useCallback((versionId: string) => void read(versionId), [read]);
  // The newest version stays the newest across a reload; a chosen older one stays chosen.
  const reload = useCallback(() => {
    const older = open && open.versionId !== open.artifact.currentVersionId;
    setReloads((count) => count + 1);
    void read(older ? open.versionId : undefined);
  }, [open, read]);

  const change = useCallback(
    async (name: ArtifactActionName, action: ArtifactsAction) => {
      if (busy) return;
      setBusy(name);
      setActionError(null);
      const result = await sendArtifactsAction(ports, action);
      const failed = !result || result.kind === "error";
      // A lost reply can still have changed the store, so the list checks again then too.
      if (!result || !failed) onChanged();
      if (!mounted.current) return;
      setBusy(null);
      if (result?.kind === "archived") {
        // Show what the host reports, not what was requested.
        setOpen((previous) => (previous ? { ...previous, artifact: result.artifact } : previous));
        return;
      }
      if (result?.kind === "deleted") {
        onDeleted();
        return;
      }
      if (result?.kind === "error" && result.code === "ARTIFACTS_NOT_FOUND") {
        setOpen(null);
        setUnavailable(true);
        onChanged();
        return;
      }
      setActionError(
        result?.kind === "error" ? result.message : t("artifactsLibrary.publishedNoReply"),
      );
    },
    [busy, ports, onChanged, onDeleted, t],
  );
  const archive = useCallback(
    () => void change("archive", { op: "archive", artifactId, archived: true }),
    [change, artifactId],
  );
  const restore = useCallback(
    () => void change("restore", { op: "archive", artifactId, archived: false }),
    [change, artifactId],
  );
  const requestDelete = useCallback(() => {
    setActionError(null);
    setConfirmingDelete(true);
  }, []);
  const cancelDelete = useCallback(() => setConfirmingDelete(false), []);
  const confirmDelete = useCallback(
    () => void change("delete", { op: "delete", artifactId }),
    [change, artifactId],
  );

  const problem = useMemo(
    () =>
      openError ? (
        <View style={styles.status}>
          <Text accessibilityRole="alert" style={styles.error}>
            {openError}
          </Text>
          <Button variant="outline" size="sm" onPress={retry}>
            {t("artifactsLibrary.retry")}
          </Button>
        </View>
      ) : null,
    [openError, retry, t],
  );
  const artifact = open?.artifact;
  const actions = useMemo(
    () =>
      artifact ? (
        <ArtifactActions
          artifact={artifact}
          busy={busy}
          confirmingDelete={confirmingDelete}
          error={actionError}
          onArchive={archive}
          onRestore={restore}
          onRequestDelete={requestDelete}
          onConfirmDelete={confirmDelete}
          onCancelDelete={cancelDelete}
        />
      ) : null,
    [
      artifact,
      busy,
      confirmingDelete,
      actionError,
      archive,
      restore,
      requestDelete,
      confirmDelete,
      cancelDelete,
    ],
  );
  const shown = open?.versions.find((version) => version.id === open.versionId);
  const comment = useMemo(
    () =>
      serverId && artifact && shown ? (
        <ArtifactComment
          key={artifact.id}
          serverId={serverId}
          artifact={artifact}
          version={shown}
        />
      ) : null,
    [serverId, artifact, shown],
  );
  if (unavailable)
    return (
      <View style={styles.status} testID="published-artifact-unavailable">
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {t("artifactsLibrary.unavailable")}
        </Text>
      </View>
    );
  if (!open)
    return (
      problem ?? (
        <View style={styles.status}>
          <ThemedLoadingSpinner uniProps={foregroundMutedColorMapping} />
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {t("artifactsLibrary.opening")}
          </Text>
        </View>
      )
    );
  return (
    <ArtifactViewer
      artifact={open.artifact}
      versions={open.versions}
      versionId={open.versionId}
      onSelectVersion={selectVersion}
      ports={ports}
      onReload={reload}
      reloadKey={reloads}
      reading={isReading}
      problem={problem}
      actions={actions}
      footer={comment}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  status: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
