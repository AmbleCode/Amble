import type { TFunction } from "i18next";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { AndroidReleaseChoice } from "./publish-model";
import type { useStorePublish } from "./use-store-publish";

type Flow = ReturnType<typeof useStorePublish>;
const TRACKS = ["internal", "alpha", "beta", "production"] as const;
function Choice({
  label,
  hint,
  selected,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  hint: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const state = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={state}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={[styles.choice, selected && styles.selected, disabled && styles.disabled]}
    >
      <View style={styles.choiceHeading}>
        <Text style={styles.choiceTitle}>{label}</Text>
        <Text style={styles.mark}>{selected ? "●" : "○"}</Text>
      </View>
      <Text style={styles.hint}>{hint}</Text>
    </Pressable>
  );
}

function TrackChoice({
  flow,
  track,
  disabled,
}: {
  flow: Flow;
  track: AndroidReleaseChoice["track"];
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const select = useCallback(
    () => flow.setAndroidRelease({ ...flow.androidRelease, track }),
    [flow, track],
  );
  return (
    <Choice
      label={t(`storePublish.tracks.${track}`)}
      hint={t(`storePublish.tracks.${track}Hint`)}
      selected={flow.androidRelease.track === track}
      disabled={disabled}
      onPress={select}
      testID={`store-publish-track-${track}`}
    />
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.hint}>{label}</Text>
      <Text selectable style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

export function androidReleaseResult(choice: AndroidReleaseChoice, t: TFunction): string {
  const track = t(`storePublish.tracks.${choice.track}`).toLowerCase();
  return choice.releaseStatus === "draft"
    ? t("storePublish.androidResult.draft", { track })
    : t("storePublish.androidResult.submitted", { track });
}

function ReleaseSummary({ flow, projectName }: { flow: Flow; projectName: string }) {
  const { t } = useTranslation();
  const release = flow.plan?.release;
  const choice = flow.androidRelease;
  let releaseLabel = t("storePublish.summary.releaseIos");
  if (flow.platform === "android")
    releaseLabel =
      choice.releaseStatus === "draft"
        ? t("storePublish.summary.releaseDraft")
        : t("storePublish.summary.releaseSubmit");
  const notDetermined = t("storePublish.summary.atBuild");
  let buildSourceValue = t("storePublish.summary.workspaceValue");
  if (flow.sourceChoice === "branch") {
    buildSourceValue = t("storePublish.summary.branchValue", { branch: flow.branch });
  } else if (flow.plan?.source.branch) {
    buildSourceValue = t("storePublish.summary.workspaceBranchValue", {
      branch: flow.plan.source.branch,
    });
  }
  return (
    <View style={styles.summary}>
      <Text style={styles.label}>{projectName}</Text>
      <Detail
        label={t("storePublish.summary.destination")}
        value={
          flow.platform === "android"
            ? t("storePublish.summary.googlePlayTrack", {
                track: t(`storePublish.tracks.${choice.track}`),
              })
            : "App Store Connect"
        }
      />
      <Detail
        label={t("storePublish.summary.appId")}
        value={release?.appIdentifier ?? t("storePublish.summary.appIdMissing")}
      />
      <Detail
        label={t("storePublish.summary.version")}
        value={release?.versionName ?? notDetermined}
      />
      {flow.platform === "android" ? (
        <Detail
          label={t("storePublish.summary.versionCode")}
          value={release?.versionCode != null ? String(release.versionCode) : notDetermined}
        />
      ) : null}
      {release?.versionCodeWillIncrement ? (
        <Text style={styles.hint}>{t("storePublish.summary.willIncrement")}</Text>
      ) : null}
      <Text style={styles.hint}>{t("storePublish.summary.staticNote")}</Text>
      <Detail label={t("storePublish.summary.buildSource")} value={buildSourceValue} />
      {flow.plan?.source.dirty ? (
        <Text style={styles.notice}>{t("storePublish.summary.dirty")}</Text>
      ) : null}
      <Detail label={t("storePublish.summary.release")} value={releaseLabel} />
      {flow.platform === "android" ? (
        <Text style={styles.hint}>{t("storePublish.summary.androidNote")}</Text>
      ) : (
        <Text style={styles.hint}>{t("storePublish.summary.iosNote")}</Text>
      )}
    </View>
  );
}

export function ReleaseReview({
  flow,
  projectName,
  busy,
}: {
  flow: Flow;
  projectName: string;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const choice = flow.androidRelease;
  const publicRelease =
    flow.platform === "android" &&
    choice.track === "production" &&
    choice.releaseStatus === "completed";
  const disabled = busy || !flow.connected || !flow.releaseOptionsSupported;
  const draft = useCallback(
    () => flow.setAndroidRelease({ ...choice, releaseStatus: "draft" }),
    [flow, choice],
  );
  const submit = useCallback(
    () => flow.setAndroidRelease({ ...choice, releaseStatus: "completed" }),
    [flow, choice],
  );
  const acknowledge = useCallback(
    () => flow.acknowledgePublicRelease(!flow.publicReleaseAcknowledged),
    [flow],
  );
  const ackState = useMemo(
    () => ({ checked: flow.publicReleaseAcknowledged }),
    [flow.publicReleaseAcknowledged],
  );
  let confirmLabel =
    choice.releaseStatus === "draft"
      ? t("storePublish.review.confirmDraft")
      : t("storePublish.review.confirmSubmit");
  if (publicRelease) confirmLabel = t("storePublish.review.confirmProduction");
  if (flow.platform === "ios") confirmLabel = t("storePublish.review.confirmIos");
  let effect =
    flow.platform === "ios"
      ? t("storePublish.review.effectIos")
      : t("storePublish.review.effectIosUpload");
  if (flow.platform === "android")
    effect =
      choice.releaseStatus === "draft"
        ? t("storePublish.review.effectDraft")
        : t("storePublish.review.effectSubmit");
  return (
    <View style={styles.section} testID="store-publish-release-review">
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("storePublish.review.heading")}
        </Text>
        <Text style={styles.hint}>{t("storePublish.review.intro")}</Text>
      </View>
      {flow.platform === "android" ? (
        <>
          <Text style={styles.label}>{t("storePublish.review.trackLabel")}</Text>
          <View
            style={styles.grid}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("storePublish.review.trackLabel")}
          >
            {TRACKS.map((track) => (
              <TrackChoice key={track} flow={flow} track={track} disabled={disabled} />
            ))}
          </View>
          {!flow.releaseOptionsSupported ? (
            <Text style={styles.notice}>{t("storePublish.review.internalOnly")}</Text>
          ) : null}
          <Text style={styles.label}>{t("storePublish.review.afterUpload")}</Text>
          <View
            style={styles.grid}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("storePublish.review.afterUpload")}
          >
            <Choice
              label={t("storePublish.review.draftTitle")}
              hint={t("storePublish.review.draftHint")}
              selected={choice.releaseStatus === "draft"}
              disabled={disabled}
              onPress={draft}
              testID="store-publish-status-draft"
            />
            <Choice
              label={t("storePublish.review.submitTitle")}
              hint={t("storePublish.review.submitHint")}
              selected={choice.releaseStatus === "completed"}
              disabled={disabled}
              onPress={submit}
              testID="store-publish-status-completed"
            />
          </View>
        </>
      ) : null}
      <ReleaseSummary flow={flow} projectName={projectName} />
      {publicRelease ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={ackState}
          onPress={acknowledge}
          disabled={busy}
          testID="store-publish-public-ack"
          style={styles.ack}
        >
          <Text style={styles.mark}>{flow.publicReleaseAcknowledged ? "☑" : "☐"}</Text>
          <Text style={styles.ackText}>{t("storePublish.review.ack")}</Text>
        </Pressable>
      ) : (
        <Text style={styles.hint}>{effect}</Text>
      )}
      <Button
        variant="default"
        onPress={flow.publish}
        disabled={busy || !flow.connected || (publicRelease && !flow.publicReleaseAcknowledged)}
        testID="store-publish-confirm"
      >
        {confirmLabel}
      </Button>
      <Button
        variant="ghost"
        onPress={flow.backToReview}
        disabled={busy}
        testID="store-publish-back-review"
      >
        {t("storePublish.review.backToReview")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.lg, fontWeight: "600" },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  choice: {
    flexGrow: 1,
    flexBasis: "45%",
    minWidth: 116,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    backgroundColor: theme.colors.surface1,
  },
  selected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentTint },
  disabled: { opacity: 0.55 },
  choiceHeading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  choiceTitle: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  mark: { color: theme.colors.accent, fontSize: theme.fontSize.base },
  summary: {
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  detail: { gap: theme.spacing[1] },
  value: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  notice: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm, lineHeight: 20 },
  ack: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  ackText: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.sm, lineHeight: 20 },
}));
