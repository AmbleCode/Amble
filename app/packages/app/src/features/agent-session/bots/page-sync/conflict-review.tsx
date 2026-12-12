import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import type { Page } from "../model";
import { createBotsPageConflictReview, type BotsPageConflictPorts } from "./conflict-review-model";
export type { BotsPageConflictPorts } from "./conflict-review-model";

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[4] },
  record: {
    gap: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    paddingBottom: theme.spacing[4],
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  footer: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  footerButton: { maxWidth: "100%" },
  footerLabel: { flexShrink: 1 },
}));
export function BotsPageConflictReview({
  visible,
  page,
  ports,
  confirm,
  onClose,
}: {
  visible: boolean;
  page: Page | null;
  ports: BotsPageConflictPorts;
  onClose(): void;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const latest = useRef(ports);
  latest.current = ports;
  const shown = useRef(visible);
  shown.current = visible;
  const [model] = useState(() =>
    createBotsPageConflictReview({
      readPage: (source) => latest.current.readPage(source),
      loadReviewed: (source, revision) => latest.current.loadReviewed(source, revision),
      current: (source) => shown.current && latest.current.current(source),
    }),
  );
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useEffect(() => {
    model.inspect(page, visible);
  }, [model, page, visible]);
  useEffect(
    () => () => {
      model.inspect(null, false);
    },
    [model],
  );
  const [feedback, setFeedback] = useState("");
  const close = useCallback(() => {
    if (model.getSnapshot().status !== "applying") onClose();
  }, [model, onClose]);
  const header = useMemo(() => ({ title: t("Compare computer version") }), [t]);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const download = useCallback(() => {
    const draft = model.getSnapshot().preservedDraft ?? model.getSnapshot().local;
    if (draft)
      void Promise.resolve(latest.current.exportDraft?.(draft)).catch(() => {
        if (shown.current)
          setFeedback(t("Could not download the device draft. (DOTS_BACKUP_FAILED)"));
      });
  }, [model, t]);
  const apply = useCallback(async () => {
    const review = model.getSnapshot();
    if (!review.local || !review.remote || review.status !== "ready") return;
    if (
      !(await confirm({
        title: t("Load reviewed computer version?"),
        message: t(
          "Replace this exact device draft and its pending remote action with the computer version shown here. Download the device draft first to keep a copy. A newer local or computer revision requires another comparison.",
        ),
        confirmLabel: t("Load reviewed version"),
        destructive: true,
      }))
    )
      return;
    if (shown.current && (await model.apply(review.reviewId))) onClose();
  }, [model, confirm, t, onClose]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {ports.exportDraft && (
          <Button
            variant="outline"
            size="sm"
            disabled={!visible || !state.local}
            onPress={download}
            style={styles.footerButton}
            textStyle={styles.footerLabel}
          >
            {state.preservedDraft
              ? t("Download preserved device draft")
              : t("Download device draft")}
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={state.status === "applying"} onPress={close}>
          {t("Cancel")}
        </Button>
        <Button
          disabled={!visible || state.status !== "ready"}
          onPress={apply}
          style={styles.footerButton}
          textStyle={styles.footerLabel}
        >
          {t("Load reviewed computer version")}
        </Button>
      </View>
    ),
    [
      ports.exportDraft,
      visible,
      state.local,
      state.preservedDraft,
      state.status,
      download,
      close,
      apply,
      t,
    ],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={close} header={header} footer={footer}>
      <View style={styles.root}>
        {state.status === "loading" && (
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {t("Reading the current computer version…")}
          </Text>
        )}
        {state.local && (
          <VersionPreview
            label={t("Device draft")}
            revision={state.local.revision}
            title={state.local.title}
            content={state.local.content}
            parentId={state.local.parentId}
          />
        )}
        {state.remote && (
          <VersionPreview
            label={t("Computer version")}
            revision={state.remote.revision}
            title={state.remote.title}
            content={state.remote.content}
            parentId={state.remote.parentId}
          />
        )}
        {state.local && (state.local.pendingShare || state.local.pendingDelete) && (
          <Text style={styles.muted}>
            {t(
              "This page has a pending remote action. Loading replaces its local recovery snapshot; download the device draft to preserve its text.",
            )}
          </Text>
        )}
        {state.code && (
          <Text accessibilityRole="alert" style={styles.muted}>
            {state.code === "DOTS_PAGE_REVIEW_UNCERTAIN"
              ? t(
                  "Loading was not confirmed. Download the preserved device draft and resolve saving through Bots recovery before comparing again.",
                )
              : t(
                  "This comparison is unavailable or changed. Your device draft is preserved; refresh before reviewing another version.",
                )}{" "}
            ({state.code})
          </Text>
        )}
        {!!feedback && (
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {feedback}
          </Text>
        )}
        {state.status === "error" && (
          <Button variant="outline" onPress={refresh}>
            {t("Refresh comparison")}
          </Button>
        )}
        {state.status === "applying" && (
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {t("Loading the reviewed version…")}
          </Text>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}
function VersionPreview({
  label,
  revision,
  title,
  content,
  parentId,
}: {
  label: string;
  revision: number;
  title: string;
  content: string;
  parentId: string | null;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.record}>
      <Text accessibilityRole="header" style={styles.heading}>
        {label} · {t("Revision")} {revision}
      </Text>
      <Text selectable style={styles.text}>
        {t("Title")}: {title}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Parent page")}: {parentId ?? t("Space root")}
      </Text>
      <Text selectable style={styles.text}>
        {content || t("Empty document")}
      </Text>
    </View>
  );
}
