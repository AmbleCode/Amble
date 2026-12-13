import { useCallback, useMemo } from "react";
import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { Button } from "@/components/ui/button";
import type { ArtifactsPorts } from "./client";
import { artifactKindLabel, artifactVersionLabel, latestVersion, selectVersion } from "./model";
import { LivePage } from "./page/live-page";

export interface ArtifactViewerProps {
  artifact: Artifact;
  versions: readonly ArtifactVersion[];
  /** Omit to show the newest version. */
  versionId?: string;
  onSelectVersion?(versionId: string): void;
  /** Lets an HTML page run and keep its data. Without it the page's source is shown. */
  ports?: ArtifactsPorts;
  /** Omit where the item cannot be read again. */
  onReload?(): void;
  /** Changes on reload, so the page starts over. */
  reloadKey?: number;
}

export function ArtifactViewer({
  artifact,
  versions,
  versionId,
  onSelectVersion,
  ports,
  onReload,
  reloadKey = 0,
}: ArtifactViewerProps) {
  const { t } = useTranslation();
  const version = selectVersion(versions, versionId);
  const newest = latestVersion(versions);
  const selectedId = version?.id ?? newest?.id;
  const { page, readOnly } = livePageOf(artifact, version, !!ports);
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
          {artifact.title}
        </Text>
        <Text style={styles.meta}>
          {artifactKindLabel(artifact.kind)}
          {version ? ` · ${artifactVersionLabel(version)}` : ""}
          {page && readOnly ? ` · ${t("artifactsLibrary.pageReadOnly")}` : ""}
        </Text>
        {page && onReload ? (
          <Button variant="ghost" size="sm" onPress={onReload} style={styles.reload}>
            {t("artifactsLibrary.pageReload")}
          </Button>
        ) : null}
      </View>
      {versions.length > 1 && onSelectVersion ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.versionStrip}
          contentContainerStyle={styles.versions}
        >
          {versions.map((candidate) => (
            <VersionButton
              key={candidate.id}
              versionId={candidate.id}
              number={candidate.version}
              selected={candidate.id === selectedId}
              onSelectVersion={onSelectVersion}
            />
          ))}
        </ScrollView>
      ) : null}
      {page && ports ? (
        <LivePage
          key={`${page.id}:${reloadKey}:${readOnly}`}
          ports={ports}
          artifactId={artifact.id}
          html={page.content}
          readOnly={readOnly}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          {version ? (
            <ArtifactBody kind={artifact.kind} version={version} />
          ) : (
            <Text style={styles.message}>This version is no longer available.</Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

/** The version to run, when this is a page that can run here, and whether it may save. */
function livePageOf(artifact: Artifact, version: ArtifactVersion | null, canRun: boolean) {
  const page = canRun && artifact.kind === "html" && version?.content ? version : null;
  const older = !!page && page.id !== artifact.currentVersionId;
  return { page, readOnly: older || artifact.archivedAt !== null };
}

function VersionButton({
  versionId,
  number,
  selected,
  onSelectVersion,
}: {
  versionId: string;
  number: number;
  selected: boolean;
  onSelectVersion(versionId: string): void;
}) {
  const handlePress = useCallback(() => onSelectVersion(versionId), [onSelectVersion, versionId]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      accessibilityLabel={`Show version ${number}`}
      accessibilityState={accessibilityState}
      onPress={handlePress}
    >
      {`v${number}`}
    </Button>
  );
}

function ArtifactBody({ kind, version }: { kind: Artifact["kind"]; version: ArtifactVersion }) {
  if (version.content.length === 0) {
    return <Text style={styles.message}>This version is empty.</Text>;
  }
  if (kind === "markdown" || kind === "diagram") {
    return <MarkdownRenderer text={version.content} selectable remoteImages="block" />;
  }
  return (
    <>
      <Text style={styles.message}>
        {kind === "html"
          ? "This page renders in the host sandbox. Its source is shown below."
          : "This image is served by the host. Its source is shown below."}
      </Text>
      <Text selectable style={styles.source}>
        {version.content}
      </Text>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    width: "100%",
    backgroundColor: theme.colors.surface0,
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    gap: theme.spacing[1],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  reload: { alignSelf: "flex-start" },
  versionStrip: { flexGrow: 0 },
  versions: {
    flexDirection: "row",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  body: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[8],
    gap: theme.spacing[4],
    maxWidth: theme.contentMaxWidth,
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  source: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.code,
    fontFamily: "monospace",
  },
}));
