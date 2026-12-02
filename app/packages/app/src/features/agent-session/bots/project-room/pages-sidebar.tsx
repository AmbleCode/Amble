import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ArrowLeft, FileText, Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SearchField } from "@/components/ui/search-field";
import { pageExcerpt, type DotsData, type Page, type BotsProject } from "../model";
import { projectPages } from "./coordinator";

const MutedFileText = withUnistyles(FileText, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

function PageRow({
  page,
  selected,
  open,
}: {
  page: Page;
  selected: boolean;
  open(pageId: string): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => open(page.id), [open, page.id]);
  const title = page.title || t("Untitled page");
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Open page: {{title}}", { title })}
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
      style={[styles.row, selected && styles.rowSelected]}
      testID={`song-project-page-${page.id}`}
    >
      <View style={styles.rowIcon}>
        <MutedFileText />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={2}>
          {pageExcerpt(page.content) || t("An empty page, ready to write.")}
        </Text>
        <Text style={styles.rowMeta}>
          {t("Edited {{date}}", {
            date: new Date(page.updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            }),
          })}
        </Text>
      </View>
    </PressHighlight>
  );
}

/**
 * The project Space's pages, shown inside the project sidebar. Back returns to the sidebar's
 * settings. Opening a page and creating one use the same Space
 * owners as the Space view; the bots read these pages through their page tools, not from here.
 */
export function ProjectPagesList({
  data,
  project,
  openPage,
  newPage,
  back,
}: {
  data: DotsData;
  project: BotsProject;
  openPage(pageId: string): void;
  newPage(): void;
  back(): void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const space = data.spaces.find((entry) => entry.id === project.spaceId);
  const pages = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return projectPages(data, project)
      .filter((page) => `${page.title} ${page.content}`.toLocaleLowerCase().includes(needle))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
  }, [data, project, query]);
  const count = pages.length;
  return (
    <View style={styles.root} testID="song-project-pages">
      <View style={styles.header}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={ArrowLeft}
          accessibilityLabel={t("Back to project settings")}
          onPress={back}
          testID="song-project-pages-back"
        />
        <View style={styles.headerText}>
          <Text style={styles.eyebrow} numberOfLines={1}>
            {space?.name.trim() || t("Pages")}
          </Text>
          <Text accessibilityRole="header" style={styles.title}>
            {t("Pages")}
          </Text>
        </View>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={Plus}
          accessibilityLabel={t("New page")}
          disabled={!space}
          onPress={newPage}
        />
      </View>
      {space ? (
        <>
          <View style={styles.search}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t("Search pages")}
              clearAccessibilityLabel={t("Clear search")}
              size="sm"
            />
          </View>
          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          >
            {pages.map((page) => (
              <PageRow
                key={page.id}
                page={page}
                selected={page.id === data.selectedPageId}
                open={openPage}
              />
            ))}
            {!count && (
              <Text style={styles.rowMeta}>
                {query.trim() ? t("No matching pages") : t("No pages yet")}
              </Text>
            )}
          </ScrollView>
        </>
      ) : (
        <Text style={styles.rowMeta}>
          {t("Choose a Space for this project in Project settings.")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    minHeight: 0,
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  search: { flexGrow: 0, flexShrink: 0 },
  list: { flex: 1, minHeight: 0 },
  listContent: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  rowSelected: { borderColor: theme.colors.accent },
  rowIcon: { paddingTop: 2 },
  rowBody: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  rowMeta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
