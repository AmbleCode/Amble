// The page title and adjacent actions adapt PageCard and PageFull from
// src/renderer/src/components/PagePreview.tsx at cc86cae54b124c5a0247ee65d67c8853e690e04e.
// Copyright (c) 2026 Eric (MIT). See legal/third-party-notices.txt.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import Download from "lucide-react-native/icons/download";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { Image, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import type { ArtifactsPorts } from "./client";
import { Dashboard, useDashboard } from "./dashboard";
import { parsePictureDataUrl } from "./kept-picture";
import {
  artifactDownload,
  artifactKindLabel,
  artifactVersionLabel,
  latestVersion,
  selectVersion,
} from "./model";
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
  reading?: boolean;
  actions?: ReactNode;
  problem?: ReactNode;
  /** Below the item. */
  footer?: ReactNode;
}

export function ArtifactViewer({
  artifact,
  versions,
  versionId,
  onSelectVersion,
  ports,
  onReload,
  reloadKey = 0,
  reading = false,
  actions,
  problem,
  footer,
}: ArtifactViewerProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const version = selectVersion(versions, versionId);
  const newest = latestVersion(versions);
  const selectedId = version?.id ?? newest?.id;
  const { page, readOnly } = livePageOf(artifact, version, !!ports);
  const versionsStrip =
    versions.length > 1 && onSelectVersion ? (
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
    ) : null;
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headingRow}>
          <View style={styles.identity}>
            <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
              {artifact.title}
            </Text>
            <View style={styles.metaRow}>
              <Text style={styles.meta}>
                {artifactKindLabel(artifact.kind)}
                {version ? ` · ${artifactVersionLabel(version)}` : ""}
              </Text>
              {page && readOnly ? (
                <Text style={[styles.meta, styles.readOnly]}>
                  {t("artifactsLibrary.pageReadOnly")}
                </Text>
              ) : null}
            </View>
          </View>
          {version ? <DownloadButton artifact={artifact} version={version} /> : null}
          {page && onReload ? (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={RefreshCw}
              loading={reading}
              onPress={onReload}
            >
              {t("artifactsLibrary.pageReload")}
            </Button>
          ) : null}
        </View>
        {versionsStrip || actions ? (
          <View style={[styles.controls, compact && styles.compactControls]}>
            {versionsStrip}
            {actions}
          </View>
        ) : null}
      </View>
      {problem}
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
      {footer}
    </View>
  );
}

/** Saves the version on screen as a file on this device. */
function DownloadButton({ artifact, version }: { artifact: Artifact; version: ArtifactVersion }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const file = artifactDownload(artifact, version);
  const save = useCallback(() => {
    if (!file) return;
    setFailed(false);
    void saveFileToDevice(
      typeof file.content === "string" ? new TextEncoder().encode(file.content) : file.content,
      file.name,
      {
        mimeType: file.mimeType,
        isActive: () => true,
      },
    ).catch(() => setFailed(true));
  }, [file]);
  if (!file) return null;
  return (
    <>
      {failed ? (
        <Text accessibilityRole="alert" style={styles.message}>
          {t("artifactsLibrary.downloadFailed")}
        </Text>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        leftIcon={Download}
        onPress={save}
        testID="artifact-download"
      >
        {t("artifactsLibrary.download")}
      </Button>
    </>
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
      size="sm"
      accessibilityLabel={`Show version ${number}`}
      accessibilityState={accessibilityState}
      onPress={handlePress}
    >
      {`v${number}`}
    </Button>
  );
}

function ArtifactBody({ kind, version }: { kind: Artifact["kind"]; version: ArtifactVersion }) {
  const blocks = useDashboard(version.content);
  const picture = useMemo(
    () =>
      kind === "image" && parsePictureDataUrl(version.content) ? { uri: version.content } : null,
    [kind, version.content],
  );
  const { t } = useTranslation();
  if (version.content.length === 0) {
    return <Text style={styles.message}>This version is empty.</Text>;
  }
  if (picture) {
    return (
      <>
        {version.note ? (
          <Text selectable style={styles.message}>
            {version.note}
          </Text>
        ) : null}
        <Image
          source={picture}
          resizeMode="contain"
          style={styles.picture}
          accessibilityLabel={version.note || t("Picture")}
        />
      </>
    );
  }
  if (kind === "dashboard" && blocks) return <Dashboard blocks={blocks} />;
  if (kind === "markdown" || kind === "diagram" || kind === "dashboard") {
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
  picture: { width: "100%", aspectRatio: 1 },
  container: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    backgroundColor: theme.colors.surface0,
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  identity: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  readOnly: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  compactControls: { flexDirection: "column", alignItems: "stretch" },
  versionStrip: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  versions: {
    flexDirection: "row",
    gap: theme.spacing[1],
  },
  body: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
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
