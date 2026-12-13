import React, { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { ChevronDown, ChevronLeft, ChevronUp } from "lucide-react-native";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { settingsStyles } from "@/styles/settings";
import type { BuiltExtension } from "./built-catalog";
import { BuiltExtensionIcon, hasBuiltExtensionIcon } from "./built-icon";
import { ExtensionActionPanel, type DownloadStatus } from "./built-extension";
import { usableDemo } from "./demo";
import { resolveDemoImage } from "./demo-media";
import { ExtensionDemoView } from "./demo-view";
import { ExtensionMark } from "./identity";
import { INSTALLED_BADGES, isInstalledStatus, type InstalledStatus } from "./installed-state";
import type { ReleasedExtension } from "./release-downloads";
import { TeamsIcon } from "./teams-icon";

export function BackToExtensions({ onBack }: { onBack(): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.back}>
      <Button variant="ghost" leftIcon={ChevronLeft} onPress={onBack}>
        {t("Back to extensions")}
      </Button>
    </View>
  );
}

export function InstalledBadge({ installed }: { installed: InstalledStatus }) {
  const { t } = useTranslation();
  const spec = INSTALLED_BADGES[installed.kind];
  return spec ? <StatusBadge size="xs" label={t(spec.label)} variant={spec.variant} /> : null;
}

/** Product artwork for a list row or detail header; packages without art use the monogram. */
export function builtExtensionIcon(entry: BuiltExtension): ReactNode {
  if (entry.id === "amble-teams") return <TeamsIcon />;
  return hasBuiltExtensionIcon(entry.id) ? <BuiltExtensionIcon entry={entry} /> : undefined;
}

/**
 * Detail for a built product. Order follows the decision a person is making: see it
 * working (demo), what their agents get, what it needs, then the next action.
 * Browsing installs nothing; the action panel only links, downloads or navigates.
 */
export function BuiltExtensionDetail({
  entry,
  subtitle,
  download,
  downloadStatus,
  installed,
  serverId,
  onBack,
  showBack,
  heading,
  panel,
  onInstalled,
}: {
  entry: BuiltExtension;
  subtitle: string;
  download?: ReleasedExtension;
  downloadStatus: DownloadStatus;
  installed: InstalledStatus;
  serverId?: string;
  onBack(): void;
  showBack: boolean;
  heading: boolean;
  /** Replaces the generic action panel (Teams judges its own host support). */
  panel?: ReactNode;
  /** Called after the computer installs the add-on, so installed state is re-read. */
  onInstalled?: () => void;
}) {
  const { t } = useTranslation();
  const [manualOpen, setManualOpen] = useState(false);
  const toggleManual = useCallback(() => setManualOpen((open) => !open), []);
  const manualState = useMemo(() => ({ expanded: manualOpen }), [manualOpen]);
  const demo = useMemo(
    () => usableDemo(entry.demo, resolveDemoImage, entry.id),
    [entry.demo, entry.id],
  );
  const operations = entry.agentOperations ?? [];
  const icon = builtExtensionIcon(entry);
  const isInstalled = isInstalledStatus(installed);
  // The leading steps describe installing by hand; Install does them. They stay reachable below.
  const manualCount = entry.manualSteps ?? (entry.status === "held" ? 0 : 1);
  const manualSteps = entry.setup.slice(0, manualCount);
  const useSteps = entry.setup.slice(manualCount);
  const actionSection = (
    <SettingsSection title={isInstalled ? t("Manage") : t("Get this extension")}>
      {panel ?? (
        <ExtensionActionPanel
          key={entry.id}
          entry={entry}
          download={download}
          downloadStatus={downloadStatus}
          installed={installed}
          serverId={serverId}
          onInstalled={onInstalled}
        />
      )}
    </SettingsSection>
  );
  return (
    <>
      <SettingsSection title={t("Extensions")} heading={heading}>
        {showBack ? <BackToExtensions onBack={onBack} /> : null}
        <View style={settingsStyles.card}>
          <View style={styles.identity}>
            <ExtensionMark name={t(entry.name)} size="lg">
              {icon}
            </ExtensionMark>
            <View style={styles.identityText}>
              <View style={styles.titleRow}>
                <Text style={styles.name}>{t(entry.name)}</Text>
                <InstalledBadge installed={installed} />
              </View>
              <Text style={settingsStyles.rowHint}>{subtitle}</Text>
              <Text style={styles.summary}>{t(entry.summary)}</Text>
            </View>
          </View>
        </View>
      </SettingsSection>
      {isInstalled ? actionSection : null}
      <SettingsSection title={t("extensionDemo.title")}>
        <View style={[settingsStyles.card, styles.demoCard]}>
          <ExtensionDemoView
            key={entry.id}
            demo={demo}
            extensionName={t(entry.name)}
            extensionVersion={entry.version}
          />
        </View>
      </SettingsSection>
      <ProseSection title={t("Overview")} paragraphs={entry.overview} translate={t} />
      <ProseSection
        title={t("Data access and limits")}
        paragraphs={entry.dataAccess}
        translate={t}
      />
      <ProseSection title={t("Built from")} paragraphs={entry.credits} translate={t} />
      <SettingsSection title={t("Requirements")}>
        <View style={settingsStyles.card}>
          <RequirementRow isFirst text={t("Listed for Windows, macOS and Linux hosts.")} />
          {entry.requirements.map((requirement) => (
            <RequirementRow key={requirement} text={t(requirement)} />
          ))}
        </View>
        <Text style={settingsStyles.rowHint}>
          {t(
            "Downloaded plugins run trusted code, so review what an add-on can do before installing it. You can disable or remove it any time in Settings > Plugins on the selected computer. Native store apps do not execute downloaded plugins.",
          )}
        </Text>
      </SettingsSection>
      {isInstalled ? null : actionSection}
      {operations.length ? (
        <SettingsSection title={t("What agents can do")}>
          <View style={settingsStyles.card}>
            {operations.map((operation, index) => (
              <View
                key={operation.method}
                style={[styles.operation, index > 0 && settingsStyles.rowBorder]}
              >
                <Text style={styles.operationTitle}>{t(operation.title)}</Text>
                <Text style={[settingsStyles.rowHint, styles.flushHint]}>
                  {t(operation.description)}
                </Text>
              </View>
            ))}
          </View>
          <Text style={settingsStyles.rowHint}>
            {t(
              "These are the operations the package declares for agents. Amble agents discover them only while the extension is installed and enabled, on a host that supports extension tools.",
            )}
          </Text>
        </SettingsSection>
      ) : null}
      {useSteps.length ? (
        <SettingsSection title={t("Get started")}>
          <View style={settingsStyles.card}>
            {useSteps.map((step, index) => (
              <StepRow key={step} number={index + 1} isFirst={index === 0} text={t(step)} />
            ))}
          </View>
        </SettingsSection>
      ) : null}
      {manualSteps.length ? (
        <SettingsSection title={t("Install it yourself")}>
          <View style={styles.back}>
            <Button
              variant="ghost"
              leftIcon={manualOpen ? ChevronUp : ChevronDown}
              onPress={toggleManual}
              accessibilityState={manualState}
            >
              {manualOpen ? t("Hide manual steps") : t("Show manual steps")}
            </Button>
          </View>
          {manualOpen ? (
            <View style={settingsStyles.card}>
              {manualSteps.map((step, index) => (
                <StepRow key={step} number={index + 1} isFirst={index === 0} text={t(step)} />
              ))}
            </View>
          ) : null}
        </SettingsSection>
      ) : null}
    </>
  );
}

/** Prose card for the store-style detail: one paragraph per entry, omitted when there is none. */
function ProseSection({
  title,
  paragraphs,
  translate,
}: {
  title: string;
  paragraphs: readonly string[] | undefined;
  translate: (text: string) => string;
}) {
  if (!paragraphs?.length) return null;
  return (
    <SettingsSection title={title}>
      <View style={[settingsStyles.card, styles.prose]}>
        {paragraphs.map((paragraph) => (
          <Text key={paragraph} selectable style={styles.proseText}>
            {translate(paragraph)}
          </Text>
        ))}
      </View>
    </SettingsSection>
  );
}

function RequirementRow({ text, isFirst = false }: { text: string; isFirst?: boolean }) {
  return (
    <View style={[styles.requirement, !isFirst && settingsStyles.rowBorder]}>
      <View style={styles.requirementMark}>
        <View style={styles.requirementDot} />
      </View>
      <Text style={[settingsStyles.rowTitle, styles.rowText]}>{text}</Text>
    </View>
  );
}

function StepRow({
  number,
  text,
  isFirst = false,
}: {
  number: number;
  text: string;
  isFirst?: boolean;
}) {
  return (
    <View style={[styles.requirement, !isFirst && settingsStyles.rowBorder]}>
      <View style={styles.stepNumber}>
        <Text style={styles.stepNumberText}>{number}</Text>
      </View>
      <Text style={[settingsStyles.rowTitle, styles.rowText]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  back: { flexDirection: "row" },
  identity: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  identityText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  name: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  summary: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[2],
  },
  demoCard: { padding: theme.spacing[4] },
  prose: { gap: theme.spacing[3], padding: theme.spacing[4] },
  proseText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.6,
  },
  operation: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  operationTitle: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  flushHint: { marginTop: 0 },
  requirement: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  requirementMark: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accentTint,
  },
  requirementDot: {
    width: theme.spacing[2],
    height: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  stepNumber: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
  },
  stepNumberText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  rowText: { flex: 1, minWidth: 0 },
}));
