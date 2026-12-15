import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import type { PageArgs } from "@getpaseo/protocol/bot-generative-results";
import { Button } from "@/components/ui/button";
import { artifactKindLabel } from "../../artifacts/model";
import { createArtifactsPorts } from "../../artifacts/ports";
import { sendArtifactsAction } from "../../artifacts/client";
import { LivePage } from "../../artifacts/page/live-page";
import { CardFrame, styles as frameStyles } from "./frame";

const PAGE_HEIGHT = 380;

interface OpenPage {
  artifact: Artifact;
  version: ArtifactVersion;
}

/**
 * A page the Bot published, running in the reply. It is the same live page the artifacts gallery
 * opens, in the same sandbox: no network, no app access, and its own saved data. An archived page or
 * an older version reads its data and cannot change it, as in the gallery.
 */
export function PageCard({
  value,
  serverId,
  readOnly,
}: {
  value: PageArgs;
  serverId: string | null | undefined;
  /** The transcript is read-only: the page runs but cannot save. */
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const ports = useMemo(() => (serverId ? createArtifactsPorts(serverId) : null), [serverId]);
  const [open, setOpen] = useState<OpenPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [reading, setReading] = useState(false);
  const [reloads, setReloads] = useState(0);
  const attempt = useRef(0);

  const load = useCallback(async () => {
    if (!ports) {
      setOpen(null);
      setRemoved(false);
      setFailed(true);
      setReading(false);
      return;
    }
    const current = ++attempt.current;
    setReading(true);
    setFailed(false);
    const result = await sendArtifactsAction(ports, { op: "get", artifactId: value.artifactId });
    if (current !== attempt.current) return;
    setReading(false);
    if (result?.kind === "error" && result.code === "ARTIFACTS_NOT_FOUND") {
      setOpen(null);
      setFailed(false);
      setRemoved(true);
      return;
    }
    if (result?.kind !== "artifact") {
      setOpen(null);
      setRemoved(false);
      setFailed(true);
      return;
    }
    setRemoved(false);
    setOpen({ artifact: result.artifact, version: result.version });
  }, [ports, value.artifactId]);

  useEffect(() => {
    void load();
  }, [load, reloads]);

  const reload = useCallback(() => setReloads((count) => count + 1), []);
  const page = open?.artifact.kind === "html" ? open : null;
  const older = page ? page.version.id !== page.artifact.currentVersionId : false;
  const locked = readOnly || older || (page?.artifact.archivedAt ?? null) !== null;

  return (
    <CardFrame caption={value.caption} testID="bot-generative-page">
      <View style={frameStyles.header}>
        <View style={styles.identity}>
          {page ? (
            <Text accessibilityRole="header" numberOfLines={2} selectable style={styles.title}>
              {page.artifact.title}
            </Text>
          ) : null}
          {page ? (
            <Text style={styles.meta}>
              {t("artifactsLibrary.publishedType", { kind: artifactKindLabel(page.artifact.kind) })}
              {locked ? ` · ${t("artifactsLibrary.pageReadOnly")}` : ""}
            </Text>
          ) : null}
        </View>
        {removed ? null : (
          <Button variant="ghost" size="sm" loading={reading} onPress={reload}>
            {t("artifactsLibrary.pageReload")}
          </Button>
        )}
      </View>
      {removed ? (
        <Text
          accessibilityLiveRegion="polite"
          style={styles.hint}
          testID="bot-generative-page-unavailable"
        >
          {t("artifactsLibrary.unavailable")}
        </Text>
      ) : !ports || failed ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {t("artifactsLibrary.publishedOpenFailed")}
        </Text>
      ) : !open ? (
        <View style={styles.status}>
          <Text style={styles.hint}>{t("artifactsLibrary.opening")}</Text>
        </View>
      ) : !page ? (
        <Text style={styles.hint}>{t("artifactsLibrary.publishedOpenFailed")}</Text>
      ) : (
        <View style={styles.page}>
          <LivePage
            key={`${page.version.id}:${reloads}:${locked}`}
            ports={ports!}
            artifactId={page.artifact.id}
            html={page.version.content}
            readOnly={locked}
          />
        </View>
      )}
    </CardFrame>
  );
}

const styles = StyleSheet.create((theme) => ({
  identity: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
  },
  page: {
    height: PAGE_HEIGHT,
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: "white",
  },
}));
