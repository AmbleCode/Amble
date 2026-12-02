import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { CARD_GRID_GAP } from "@/components/fluid-grid";
import type { ImportProject, SetupImportModel } from "@/features/knowledge-and-memory/setup-import";
import { CURATED_SKILLS, type CuratedSkill } from "./curated-skills";
import { SkillCard } from "./skill-card";
import { SkillMarketplaceDetail } from "./detail";

const CARD_WIDTH = 280;

interface SkillMarketplaceSectionProps {
  /** Names already present in the selected computer's catalog. */
  installed: ReadonlySet<string>;
  computerName: string;
  installAvailable: boolean;
  projects: readonly ImportProject[];
  /** Seeds a reviewed host import for one curated skill. Nothing is written yet. */
  createInstallModel(skill: CuratedSkill): SetupImportModel;
  onInstalled(): void;
}

function matches(skill: CuratedSkill, term: string): boolean {
  if (!term) return true;
  const haystack = [skill.title, skill.summary, skill.category, skill.id, ...skill.highlights]
    .join(" ")
    .toLowerCase();
  return term
    .toLowerCase()
    .split(/\s+/u)
    .filter(Boolean)
    .every((part) => haystack.includes(part));
}

export function SkillMarketplaceSection({
  installed,
  computerName,
  installAvailable,
  projects,
  createInstallModel,
  onInstalled,
}: SkillMarketplaceSectionProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Category filters are hidden for now; search still matches category text.
  const rows = useMemo(
    () => CURATED_SKILLS.filter((skill) => matches(skill, search.trim())),
    [search],
  );
  const selected = useMemo(
    () => CURATED_SKILLS.find((skill) => skill.id === selectedId) ?? null,
    [selectedId],
  );
  const clearSearch = useCallback(() => setSearch(""), []);
  const back = useCallback(() => setSelectedId(null), []);
  const selectSkill = useCallback((skill: CuratedSkill) => setSelectedId(skill.id), []);

  return (
    <SettingsSection title={t("settings.host.skills.marketplace.title")}>
      <Text style={styles.scope}>{t("settings.host.skills.marketplace.description")}</Text>
      {selected ? (
        <SkillMarketplaceDetail
          key={selected.id}
          skill={selected}
          installed={installed.has(selected.id)}
          computerName={computerName}
          installAvailable={installAvailable}
          projects={projects}
          createInstallModel={createInstallModel}
          onBack={back}
          onInstalled={onInstalled}
        />
      ) : (
        <>
          <View style={styles.toolbar}>
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t("settings.host.skills.marketplace.search")}
              clearAccessibilityLabel={t("settings.host.skills.marketplace.clearSearch")}
              testID="skill-marketplace-search"
              style={styles.search}
            />
            <Text style={styles.muted} accessibilityLiveRegion="polite">
              {t("settings.host.skills.marketplace.resultCount", {
                shown: rows.length,
                total: CURATED_SKILLS.length,
              })}
            </Text>
          </View>
          {rows.length === 0 ? (
            <View style={styles.empty} testID="skill-marketplace-empty">
              <Text style={styles.muted}>{t("settings.host.skills.marketplace.noResults")}</Text>
              <Button variant="outline" size="sm" onPress={clearSearch}>
                {t("settings.host.skills.marketplace.clearFilters")}
              </Button>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator
              contentContainerStyle={styles.grid}
              testID="skill-marketplace-grid"
            >
              {rows.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  width={CARD_WIDTH}
                  installed={installed.has(skill.id)}
                  onSelect={selectSkill}
                />
              ))}
            </ScrollView>
          )}
        </>
      )}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  scope: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[3],
  },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[4],
  },
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 240, maxWidth: "100%" },
  grid: {
    flexDirection: "row",
    gap: CARD_GRID_GAP,
    paddingBottom: theme.spacing[2],
  },
  empty: {
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[6],
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
