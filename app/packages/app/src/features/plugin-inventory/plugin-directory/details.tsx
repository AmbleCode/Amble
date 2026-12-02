import { useCallback, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { ChevronLeft, Puzzle } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { PluginDirectoryProps } from "./index";
import {
  directoryCompatibility,
  directoryInstallBlock,
  directoryPinnedSourceUrl,
  type PluginDirectoryEntry,
} from "./model";
import { DirectoryStatus } from "./status";

const PluginGlyph = withUnistyles(Puzzle);
const glyphColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text selectable style={styles.factValue}>
        {children}
      </Text>
    </View>
  );
}

function SidebarSection({
  title,
  heading = true,
  children,
}: {
  title: string;
  heading?: boolean;
  children: ReactNode;
}) {
  return (
    <SettingsSection title={title} heading={heading} flush>
      <View style={styles.sidebarSectionContent}>{children}</View>
    </SettingsSection>
  );
}

/** Metadata only; the injected Settings owner retains source trust and host authority. */
export function DirectoryDetails({
  entry,
  options,
  onBack,
}: {
  entry: PluginDirectoryEntry;
  options: PluginDirectoryProps;
  onBack(): void;
}) {
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const [section, setSection] = useState<"details" | "source">("details");
  const [wide, setWide] = useState(false);
  // Settings can be a narrow pane in a wide window. Measure the available content.
  const measure = useCallback((event: LayoutChangeEvent) => {
    setWide(event.nativeEvent.layout.width >= 640);
  }, []);
  const showDetails = useCallback(() => setSection("details"), []);
  const showSource = useCallback(() => setSection("source"), []);
  const block = directoryInstallBlock(entry, options);
  const compatibility = directoryCompatibility(entry);
  const install = useCallback(() => {
    if (!directoryInstallBlock(entry, options)) options.onInstall(entry);
  }, [entry, options]);

  return (
    <SettingsSection title="Community Plugins" testID="plugin-directory" onLayout={measure}>
      <View style={styles.back}>
        <Button variant="ghost" size={size} leftIcon={ChevronLeft} onPress={onBack}>
          Back to plugins
        </Button>
      </View>
      <View style={styles.header} testID="directory-detail-header">
        <View style={[styles.mark, compact && styles.compactMark]}>
          <PluginGlyph size={ICON_SIZE.lg * 2} uniProps={glyphColor} />
        </View>
        <View style={styles.identity}>
          <Text accessibilityRole="header" style={styles.name}>
            {entry.name}
          </Text>
          <Text style={styles.muted}>
            {entry.author.name} · {entry.id}
          </Text>
          <Text style={styles.description}>{entry.description}</Text>
          <View style={styles.installActions}>
            <Button variant="default" size={size} disabled={block !== null} onPress={install}>
              Install
            </Button>
            <Text style={styles.muted}>On selected computer</Text>
            <DirectoryStatus entry={entry} />
          </View>
          {block ? (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {block === compatibility.explanation
                ? `${compatibility.label}. Installation unavailable.`
                : block}
            </Text>
          ) : null}
        </View>
      </View>
      <View
        style={styles.navigation}
        accessibilityRole="tablist"
        accessibilityLabel="Plugin information"
      >
        <View style={[styles.navItem, section === "details" && styles.selected]}>
          <Button
            variant="ghost"
            size={size}
            accessibilityRole="tab"
            accessibilityState={section === "details" ? SELECTED : UNSELECTED}
            onPress={showDetails}
            textStyle={section === "details" ? styles.activeLabel : undefined}
          >
            Details
          </Button>
        </View>
        <View style={[styles.navItem, section === "source" && styles.selected]}>
          <Button
            variant="ghost"
            size={size}
            accessibilityRole="tab"
            accessibilityState={section === "source" ? SELECTED : UNSELECTED}
            onPress={showSource}
            textStyle={section === "source" ? styles.activeLabel : undefined}
          >
            Source & licence
          </Button>
        </View>
      </View>
      <View style={[styles.body, wide && styles.columns]} testID="directory-detail-body">
        <View style={styles.content} testID="directory-detail-content">
          {section === "details" ? (
            <>
              <SettingsSection title="About this plugin" flush>
                <Text style={styles.prose}>{entry.description}</Text>
              </SettingsSection>
              <SettingsSection title="Compatibility details" flush>
                <Text style={styles.prose}>{compatibility.explanation}</Text>
                <View style={styles.facts}>
                  <Fact
                    label={
                      entry.verification.status === "not-tested"
                        ? "Target foundation SDK"
                        : "Checked foundation SDK"
                    }
                  >
                    {entry.verification.foundationVersion}
                  </Fact>
                  {entry.requirements.paseo ? (
                    <Fact label="Required foundation SDK">{entry.requirements.paseo}</Fact>
                  ) : null}
                  {entry.verification.checkedAt ? (
                    <Fact label="Checked">{entry.verification.checkedAt}</Fact>
                  ) : null}
                </View>
                {entry.verification.detail ? (
                  <Text style={styles.muted}>{entry.verification.detail}</Text>
                ) : null}
              </SettingsSection>
              <SettingsSection title="Access on this computer" flush>
                <Text style={styles.prose}>
                  Plugins are trusted, unsandboxed code. Server code can access the selected
                  computer; client contributions run inside Amble.
                </Text>
              </SettingsSection>
            </>
          ) : (
            <>
              <SettingsSection title="Original author" flush>
                <Text style={styles.prose}>
                  {entry.author.name} · {entry.id}
                </Text>
                <Text style={styles.muted}>
                  Listed from the Amble community registry. Original names, authorship and project
                  history remain with the upstream project.
                </Text>
              </SettingsSection>
              <SettingsSection title="Licence" flush>
                <Text style={styles.prose}>
                  {entry.license} primary licence text was found in the audited artifact.
                  Dependencies, assets and service terms may have separate conditions.
                </Text>
              </SettingsSection>
              <SettingsSection title="Install source" flush>
                <Text selectable style={styles.source}>
                  {entry.installInput.source}
                </Text>
                {entry.installInput.ref ? (
                  <Text selectable style={styles.source}>
                    Ref: {entry.installInput.ref}
                  </Text>
                ) : null}
              </SettingsSection>
            </>
          )}
        </View>
        <View
          style={[styles.sidebar, wide ? styles.sidebarWide : styles.sidebarStacked]}
          testID="directory-detail-sidebar"
        >
          <SidebarSection title="Amble compatibility">
            <View style={styles.badge}>
              <StatusBadge label={compatibility.label} variant={compatibility.variant} />
            </View>
          </SidebarSection>
          <SidebarSection title="Installation" heading={false}>
            <View style={styles.facts}>
              <Fact label="Identifier">{entry.runtimeId}</Fact>
              <Fact label="Audited version">{entry.version}</Fact>
              <Fact label="Licence">{entry.license}</Fact>
            </View>
          </SidebarSection>
          {entry.categories.length ? (
            <SidebarSection title="Categories">
              <View style={styles.categories}>
                {entry.categories.map((category) => (
                  <StatusBadge key={category} label={category} />
                ))}
              </View>
            </SidebarSection>
          ) : null}
          <SidebarSection title="Resources">
            <View style={styles.resources}>
              <ExternalLink
                href={`https://github.com/${entry.author.github}`}
                label="Author on GitHub"
              />
              <ExternalLink href={directoryPinnedSourceUrl(entry)} label="Pinned source" />
              <ExternalLink href={entry.sourceUrl} label="Project history" />
              <ExternalLink href={entry.licenseUrl} label="Pinned licence" />
            </View>
          </SidebarSection>
        </View>
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  back: { alignItems: "flex-start" },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[6],
    paddingVertical: theme.spacing[6],
  },
  mark: {
    width: theme.spacing[24],
    height: theme.spacing[24],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  compactMark: { width: theme.spacing[16], height: theme.spacing[16] },
  identity: { flex: 1, minWidth: 0, gap: theme.spacing[2] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.medium,
    lineHeight: theme.fontSize["2xl"] * 1.3,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    flexShrink: 1,
  },
  description: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  installActions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  navigation: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[4],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  navItem: {
    paddingBottom: theme.spacing[2],
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  selected: { borderBottomColor: theme.colors.accent },
  activeLabel: { color: theme.colors.foreground },
  body: { gap: theme.spacing[8], paddingTop: theme.spacing[6] },
  columns: { flexDirection: "row", alignItems: "flex-start" },
  content: { flex: 1, minWidth: 0, gap: theme.spacing[8] },
  prose: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.6,
  },
  badge: { alignItems: "flex-start" },
  facts: { gap: theme.spacing[3] },
  fact: { gap: theme.spacing[1], minWidth: 0 },
  factLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  factValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    flexShrink: 1,
  },
  source: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    fontFamily: theme.fontFamily.mono,
  },
  sidebar: { gap: theme.spacing[6], minWidth: 0 },
  // SettingsSection insets headings; give every sidebar group's content that rail.
  sidebarSectionContent: { paddingLeft: theme.spacing[1] },
  sidebarWide: {
    width: theme.spacing[32] + theme.spacing[20],
    paddingLeft: theme.spacing[6],
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
  },
  sidebarStacked: {
    paddingTop: theme.spacing[6],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  resources: { alignItems: "flex-start", gap: theme.spacing[3] },
}));
