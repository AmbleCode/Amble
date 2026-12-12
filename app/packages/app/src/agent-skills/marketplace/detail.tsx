import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Image, Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowLeft, Check, ChevronDown, ChevronUp, FileText } from "lucide-react-native";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import type { ImportProject, SetupImportModel } from "@/features/knowledge-and-memory/setup-import";
import type { CuratedSkill } from "./curated-skills";
import { skillThumbnailSource } from "./thumbnails";

const ThemedArrowLeft = withUnistyles(ArrowLeft);
const ThemedCheck = withUnistyles(Check);
const ThemedFile = withUnistyles(FileText);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronUp = withUnistyles(ChevronUp);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentIcon = (theme: Theme) => ({ color: theme.colors.accent });

interface SkillDetailProps {
  skill: CuratedSkill;
  installed: boolean;
  computerName: string;
  installAvailable: boolean;
  projects: readonly ImportProject[];
  createInstallModel(skill: CuratedSkill): SetupImportModel;
  onBack(): void;
  onInstalled(): void;
}

/**
 * The skill's own description and review surface.
 *
 * It replaces the generic setup-import form for marketplace entries: the person
 * reads what the skill does, inspects the exact SKILL.md, chooses a project and
 * approves the same reviewed host import. Host authority is unchanged.
 */
export function SkillMarketplaceDetail({
  skill,
  installed,
  computerName,
  installAvailable,
  projects,
  createInstallModel,
  onBack,
  onInstalled,
}: SkillDetailProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const thumbnail = skillThumbnailSource(skill.id);
  const [model] = useState(() => createInstallModel(skill));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [showContents, setShowContents] = useState(false);
  const notified = useRef<string | null>(null);

  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);

  useEffect(() => {
    const revision = state.preview?.revision;
    if (state.result?.status !== "imported" || !revision) return;
    if (notified.current === revision) return;
    notified.current = revision;
    onInstalled();
  }, [onInstalled, state.preview, state.result]);

  const projectOptions = useMemo(
    () => projects.map((project) => ({ id: project.id, value: project.id, label: project.name })),
    [projects],
  );
  const selectedProject = useMemo(
    () => (state.project ? { label: state.project.name } : null),
    [state.project],
  );
  const selectProject = useCallback(
    (id: string) => model.selectProject(projects.find((project) => project.id === id) ?? null),
    [model, projects],
  );
  const review = useCallback(() => {
    void model.preview();
  }, [model]);
  const install = useCallback(() => {
    void model.apply();
  }, [model]);
  const toggleContents = useCallback(() => setShowContents((value) => !value), []);
  const contentsLabel = showContents
    ? t("settings.host.skills.marketplace.hideContents")
    : t("settings.host.skills.marketplace.inspectAccessibility", { name: skill.title });
  const fileRowStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.metaRow,
      styles.fileRowTrigger,
      (Boolean(hovered) || pressed) && styles.fileRowActive,
    ],
    [],
  );

  const conflict = state.preview?.files.some((file) => file.status === "conflict") ?? false;
  const expandedState = useMemo(() => ({ expanded: showContents }), [showContents]);
  let installContent: ReactNode;
  if (installed) {
    installContent = (
      <View style={styles.installedRow} testID="skill-marketplace-detail-installed">
        <ThemedCheck size={16} uniProps={accentIcon} />
        <View style={styles.installedCopy}>
          <Text style={styles.installedTitle}>
            {t("settings.host.skills.marketplace.installedOn", { computer: computerName })}
          </Text>
          <Text style={settingsStyles.rowHint}>
            {t("settings.host.skills.marketplace.installedHint")}
          </Text>
        </View>
      </View>
    );
  } else if (!installAvailable) {
    installContent = (
      <Text style={settingsStyles.rowHint}>
        {t("settings.host.skills.marketplace.unavailable", { computer: computerName })}
      </Text>
    );
  } else if (state.result?.status === "imported") {
    installContent = (
      <View style={styles.installedRow} testID="skill-marketplace-detail-complete">
        <ThemedCheck size={16} uniProps={accentIcon} />
        <View style={styles.installedCopy}>
          <Text style={styles.installedTitle}>
            {t("settings.host.skills.marketplace.installComplete", {
              name: skill.title,
              project: state.project?.name ?? "",
            })}
          </Text>
          <Text style={settingsStyles.rowHint}>
            {t("settings.host.skills.marketplace.installReadyHint")}
          </Text>
        </View>
      </View>
    );
  } else {
    installContent = (
      <>
        <Text style={settingsStyles.rowHint}>
          {t("settings.host.skills.marketplace.installHint", { computer: computerName })}
        </Text>
        <SelectField
          label={t("settings.host.skills.marketplace.project")}
          value={state.project?.id ?? null}
          selectedDisplay={selectedProject}
          options={projectOptions}
          placeholder={t("settings.host.skills.marketplace.chooseProject")}
          emptyText={t("settings.host.skills.marketplace.noProjects")}
          onChange={selectProject}
          size={size}
          disabled={state.busy}
          testID={`skill-marketplace-project-${skill.id}`}
          triggerTestID={`skill-marketplace-project-trigger-${skill.id}`}
        />
        {state.preview ? (
          <PreviewReview
            destination={state.preview.destination}
            files={state.preview.files}
            conflict={conflict}
            reviewed={state.reviewed}
            busy={state.busy}
            onReviewed={model.approve}
            onReview={review}
            onInstall={install}
            onBack={model.back}
            size={size}
            skillId={skill.id}
          />
        ) : (
          <>
            <Text style={settingsStyles.rowHint}>
              {t("settings.host.skills.marketplace.reviewHint")}
            </Text>
            <Button
              size={size}
              onPress={review}
              disabled={!state.project || state.busy}
              loading={state.busy}
              testID={`skill-marketplace-review-${skill.id}`}
            >
              {t("settings.host.skills.marketplace.reviewFiles")}
            </Button>
          </>
        )}
        {state.result ? (
          <Text accessibilityRole="alert" style={styles.warning}>
            {t("settings.host.skills.marketplace.installPartial")}
          </Text>
        ) : null}
        {state.error ? (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
            {state.error}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <View style={styles.detail} testID={`skill-marketplace-detail-${skill.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("settings.host.skills.marketplace.back")}
        onPress={onBack}
        style={styles.backRow}
        testID="skill-marketplace-back"
      >
        <ThemedArrowLeft size={16} uniProps={mutedIcon} />
        <Text style={styles.backText}>{t("settings.host.skills.marketplace.back")}</Text>
      </Pressable>

      <View style={styles.hero}>
        {thumbnail ? (
          <Image
            source={thumbnail}
            resizeMode="cover"
            accessibilityLabel={t("settings.host.skills.marketplace.artwork", {
              name: skill.title,
            })}
            style={styles.heroImage}
          />
        ) : (
          <View style={styles.heroFallback}>
            <Text style={styles.monogram}>{skill.title.slice(0, 1)}</Text>
          </View>
        )}
      </View>

      <View style={styles.heading}>
        <Text style={styles.category}>{skill.category}</Text>
        <Text style={styles.title}>{skill.title}</Text>
        <Text style={styles.summary}>{skill.summary}</Text>
      </View>

      <View style={styles.covers}>
        <Text style={styles.eyebrow}>{t("settings.host.skills.marketplace.covers")}</Text>
        {skill.highlights.map((highlight) => (
          <View key={highlight} style={styles.bulletRow}>
            <View style={styles.bulletDot} />
            <Text style={styles.bulletText}>{highlight}</Text>
          </View>
        ))}
      </View>

      <View style={styles.metaCard}>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>{t("settings.host.skills.marketplace.source")}</Text>
          <Text style={styles.metaValue}>{skill.source}</Text>
        </View>
        <View style={styles.metaDivider} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={contentsLabel}
          accessibilityState={expandedState}
          accessibilityHint={t("settings.host.skills.marketplace.fileHint")}
          onPress={toggleContents}
          style={fileRowStyle}
          testID="skill-marketplace-inspect"
        >
          <Text style={styles.metaLabel}>{t("settings.host.skills.marketplace.includes")}</Text>
          <View style={styles.fileRow}>
            <ThemedFile size={14} uniProps={mutedIcon} />
            <Text style={styles.metaValue}>SKILL.md</Text>
            {showContents ? (
              <ThemedChevronUp size={14} uniProps={mutedIcon} />
            ) : (
              <ThemedChevronDown size={14} uniProps={mutedIcon} />
            )}
          </View>
        </Pressable>
      </View>

      {showContents ? (
        <ScrollableCodeSurface
          accessibilityLabel={t("settings.host.skills.marketplace.fileContents", {
            name: skill.title,
          })}
          maxHeight={260}
          testID="skill-marketplace-contents"
        >
          {skill.text}
        </ScrollableCodeSurface>
      ) : null}

      <View style={styles.installCard}>
        <Text style={styles.installTitle}>
          {t("settings.host.skills.marketplace.installTitle")}
        </Text>
        {installContent}
      </View>
    </View>
  );
}

function PreviewReview({
  destination,
  files,
  conflict,
  reviewed,
  busy,
  onReviewed,
  onReview,
  onInstall,
  onBack,
  size,
  skillId,
}: {
  destination: string;
  files: { path: string; status: "new" | "identical" | "conflict" }[];
  conflict: boolean;
  reviewed: boolean;
  busy: boolean;
  onReviewed(reviewed: boolean): void;
  onReview(): void;
  onInstall(): void;
  onBack(): void;
  size: "sm" | "md";
  skillId: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.review}>
      <View style={styles.destinationRow}>
        <Text style={styles.metaLabel}>{t("settings.host.skills.marketplace.destination")}</Text>
        <Text selectable style={styles.destinationValue}>
          {destination}
        </Text>
      </View>
      {files.map((file) => (
        <View key={file.path} style={styles.previewFile}>
          <Text selectable style={styles.previewPath}>
            {file.path}
          </Text>
          <Text style={styles.previewStatus}>{statusLabel(file.status, t)}</Text>
        </View>
      ))}
      {conflict ? (
        <Text style={styles.warning}>{t("settings.host.skills.marketplace.conflictHint")}</Text>
      ) : (
        <View style={styles.approval}>
          <Switch
            value={reviewed}
            onValueChange={onReviewed}
            accessibilityLabel={t("settings.host.skills.marketplace.approveLabel")}
            testID={`skill-marketplace-approved-${skillId}`}
            disabled={busy}
          />
          <Text style={[settingsStyles.rowHint, styles.approvalLabel]}>
            {t("settings.host.skills.marketplace.approveLabel")}
          </Text>
        </View>
      )}
      <View style={styles.actions}>
        <Button size={size} variant="outline" onPress={onBack} disabled={busy}>
          {t("settings.host.skills.marketplace.changeProject")}
        </Button>
        <Button size={size} variant="outline" onPress={onReview} disabled={busy}>
          {t("settings.host.skills.marketplace.reviewFiles")}
        </Button>
        <Button
          size={size}
          onPress={onInstall}
          disabled={busy || !reviewed || conflict}
          loading={busy}
          testID={`skill-marketplace-apply-${skillId}`}
        >
          {t("settings.host.skills.marketplace.installSkill")}
        </Button>
      </View>
    </View>
  );
}

function statusLabel(status: "new" | "identical" | "conflict", t: TFunction): string {
  if (status === "new") return t("settings.host.skills.marketplace.fileNew");
  if (status === "identical") return t("settings.host.skills.marketplace.fileIdentical");
  return t("settings.host.skills.marketplace.fileConflict");
}

const styles = StyleSheet.create((theme) => ({
  detail: {
    gap: theme.spacing[4],
    minWidth: 0,
    paddingBottom: theme.spacing[2],
  },
  backRow: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[1],
  },
  backText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  hero: {
    width: "100%",
    aspectRatio: 2,
    maxHeight: 320,
    borderRadius: theme.borderRadius.xl,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  heroImage: { width: "100%", height: "100%" },
  heroFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  monogram: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize["4xl"],
    fontWeight: theme.fontWeight.medium,
  },
  heading: { gap: theme.spacing[2] },
  category: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.medium,
  },
  summary: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
  covers: { gap: theme.spacing[2] },
  eyebrow: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  bulletDot: {
    width: 6,
    height: 6,
    marginTop: 7,
    borderRadius: 3,
    backgroundColor: theme.colors.accent,
  },
  bulletText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  metaCard: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    paddingHorizontal: theme.spacing[4],
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
  },
  metaDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
  },
  metaLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  metaValue: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textAlign: "right",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  fileRowTrigger: {
    marginHorizontal: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  fileRowActive: {
    backgroundColor: theme.colors.surface2,
  },
  installCard: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  installTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  installedRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  installedCopy: { flex: 1, minWidth: 0 },
  installedTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  review: { gap: theme.spacing[3] },
  destinationRow: { gap: theme.spacing[1] },
  destinationValue: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  previewFile: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  previewPath: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  previewStatus: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  approval: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  approvalLabel: { flex: 1, minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  warning: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
