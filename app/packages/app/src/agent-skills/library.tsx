import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { useToast } from "@/contexts/toast-context";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

const STARTERS = [
  ["weekly-review-planning", "settings.explore.promptReview"],
  ["llm-wiki", "settings.explore.promptWiki"],
  ["excalidraw", "settings.explore.promptDiagram"],
] as const;

type Group = "built-in" | "optional";

/**
 * Skills that ship with the computer but stay off until added. Built-in skills are offered first;
 * optional ones are the heavier or more specialised ones. Only an added skill reaches an agent.
 */
export function SkillLibrarySection({
  serverId,
  computerName,
  search: sharedSearch,
  installedOnly = false,
  featuredOnly = false,
  onShowAll,
}: {
  serverId: string;
  computerName: string;
  search?: string;
  installedOnly?: boolean;
  featuredOnly?: boolean;
  onShowAll?(): void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "skillLibrary");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const query = useFetchQuery<AgentSkillCatalogItem[], Error>({
    queryKey: ["host", serverId, "skill-library"],
    queryFn: () => {
      if (!client) throw new Error("SKILL_LIBRARY_OFFLINE");
      return client.listAgentSkillLibrary();
    },
    enabled: visible && connected && supported && canManage && client !== null,
    retry: false,
    dataShape: "value",
    staleTimeMs: 0,
  });
  const [localSearch, setSearch] = useState("");
  const search = sharedSearch ?? localSearch;
  const [group, setGroup] = useState<Group>("built-in");
  const [openId, setOpenId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const refetch = query.refetch;

  const categories = useMemo(() => {
    const term = search.trim().toLowerCase();
    const grouped = new Map<string, AgentSkillCatalogItem[]>();
    for (const item of query.data ?? []) {
      if (
        !item.library ||
        (sharedSearch !== undefined && Boolean(item.installed) !== installedOnly)
      )
        continue;
      // A search looks through both groups, so nobody has to guess which one holds a skill.
      if (term) {
        const haystack = `${item.name} ${item.description} ${item.library.category}`;
        if (!haystack.toLowerCase().includes(term)) continue;
      } else if (!installedOnly && item.library.group !== group) continue;
      const rows = grouped.get(item.library.category) ?? [];
      rows.push(item);
      grouped.set(item.library.category, rows);
    }
    return [...grouped].sort(([a], [b]) => a.localeCompare(b));
  }, [group, installedOnly, query.data, search, sharedSearch]);

  const view = useCallback(
    async (item: AgentSkillCatalogItem) => {
      setInstructions(null);
      if (openId === item.id) {
        setOpenId(null);
        return;
      }
      setOpenId(item.id);
      try {
        const detail = await client?.readAgentSkillCatalogEntry(item.id);
        setInstructions(detail?.content ?? null);
      } catch {
        toast.error(t("settings.host.skills.library.loadFailed"));
      }
    },
    [client, openId, t, toast],
  );

  const add = useCallback(
    async (item: AgentSkillCatalogItem) => {
      if (!client) return;
      const name = item.name;
      const lines = [t("settings.host.skills.library.confirmMessage", { computer: computerName })];
      if (item.library?.hasScripts) lines.push(t("settings.host.skills.library.confirmScripts"));
      if (item.library?.needsHermes) lines.push(t("settings.host.skills.library.needsHermes"));
      const confirmed = await confirmDialog({
        title: t("settings.host.skills.library.confirmTitle", { name }),
        message: lines.join("\n\n"),
        confirmLabel: t("settings.host.skills.library.add"),
      });
      if (!confirmed) return;
      setBusyId(item.id);
      try {
        const result = await client.installAgentSkillLibraryEntry(item.id);
        if (result.status === "conflict") {
          toast.error(t("settings.host.skills.library.conflict", { name }));
        } else {
          toast.show(t("settings.host.skills.library.addedToast", { name }));
        }
        await refetch();
      } catch {
        toast.error(t("settings.host.skills.library.addFailed", { name }));
      } finally {
        setBusyId(null);
      }
    },
    [client, computerName, refetch, t, toast],
  );

  const remove = useCallback(
    async (item: AgentSkillCatalogItem) => {
      if (!client) return;
      const name = item.name;
      const confirmed = await confirmDialog({
        title: t("settings.host.skills.catalog.removeTitle", { name }),
        message: t("settings.host.skills.library.removeMessage"),
        confirmLabel: t("settings.host.skills.actions.remove"),
        destructive: true,
      });
      if (!confirmed) return;
      setBusyId(item.id);
      try {
        const result = await client.removeAgentSkillCatalogEntry(item.id, item.revision);
        if (result.status === "conflict") toast.error(t("settings.host.skills.library.loadFailed"));
        await refetch();
      } catch {
        toast.error(t("settings.host.skills.library.removeFailed", { name }));
      } finally {
        setBusyId(null);
      }
    },
    [client, refetch, t, toast],
  );

  const showBuiltIn = useCallback(() => setGroup("built-in"), []);
  const showOptional = useCallback(() => setGroup("optional"), []);

  if (!connected || !supported || !canManage) return null;
  if (featuredOnly) {
    return (
      <StarterSkillsSection
        items={query.data}
        openId={openId}
        instructions={instructions}
        busy={busyId !== null}
        onView={view}
        onAdd={add}
        onRemove={remove}
        onShowAll={onShowAll}
      />
    );
  }
  const searching = search.trim().length > 0;
  return (
    <SettingsSection
      title={t(
        installedOnly ? "settings.explore.installedLibrary" : "settings.host.skills.library.title",
      )}
    >
      <View style={styles.body} testID="skill-library">
        {installedOnly ? null : (
          <Text style={styles.muted}>{t("settings.host.skills.library.intro")}</Text>
        )}
        {sharedSearch === undefined ? (
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("settings.host.skills.catalog.search")}
            clearAccessibilityLabel={t("settings.host.skills.catalog.clearSearch")}
            testID="skill-library-search"
          />
        ) : null}
        {searching || installedOnly ? null : (
          <LibraryGroupTabs group={group} onBuiltIn={showBuiltIn} onOptional={showOptional} />
        )}
        <LibraryStatus
          loading={query.isLoading}
          error={Boolean(query.error)}
          empty={Boolean(query.data && categories.length === 0)}
        />
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          nestedScrollEnabled
        >
          {categories.map(([category, items]) => (
            <View key={category} style={styles.category}>
              <Text accessibilityRole="header" style={styles.categoryName}>
                {category.replace(/-/g, " ")}
              </Text>
              {items.map((item) => (
                <LibraryRow
                  key={item.id}
                  item={item}
                  open={openId === item.id}
                  instructions={openId === item.id ? instructions : null}
                  busy={busyId !== null}
                  onView={view}
                  onAdd={add}
                  onRemove={remove}
                />
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
    </SettingsSection>
  );
}

function StarterSkillsSection({
  items,
  openId,
  instructions,
  busy,
  onView,
  onAdd,
  onRemove,
  onShowAll,
}: {
  items: AgentSkillCatalogItem[] | undefined;
  openId: string | null;
  instructions: string | null;
  busy: boolean;
  onView(item: AgentSkillCatalogItem): Promise<void>;
  onAdd(item: AgentSkillCatalogItem): Promise<void>;
  onRemove(item: AgentSkillCatalogItem): Promise<void>;
  onShowAll?(): void;
}) {
  const { t } = useTranslation();
  const rows = STARTERS.flatMap(([name, prompt]) => {
    const item = items?.find((candidate) => candidate.name === name && !candidate.installed);
    return item ? [{ item, prompt }] : [];
  });
  if (!rows.length) return null;
  return (
    <SettingsSection title={t("settings.explore.starterSkills")}>
      <View style={styles.starters}>
        {rows.map(({ item, prompt }) => (
          <LibraryRow
            key={item.id}
            item={item}
            prompt={t(prompt)}
            open={openId === item.id}
            instructions={openId === item.id ? instructions : null}
            busy={busy}
            onView={onView}
            onAdd={onAdd}
            onRemove={onRemove}
          />
        ))}
      </View>
      <Button size="sm" variant="outline" onPress={onShowAll}>
        {t("settings.explore.showAllSkills")}
      </Button>
    </SettingsSection>
  );
}

function LibraryGroupTabs({
  group,
  onBuiltIn,
  onOptional,
}: {
  group: Group;
  onBuiltIn(): void;
  onOptional(): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.tabs}>
      <Button
        size="sm"
        variant={group === "built-in" ? "secondary" : "ghost"}
        onPress={onBuiltIn}
        testID="skill-library-built-in"
      >
        {t("settings.host.skills.library.builtIn")}
      </Button>
      <Button
        size="sm"
        variant={group === "optional" ? "secondary" : "ghost"}
        onPress={onOptional}
        testID="skill-library-optional"
      >
        {t("settings.host.skills.library.optional")}
      </Button>
    </View>
  );
}

function LibraryStatus({
  loading,
  error,
  empty,
}: {
  loading: boolean;
  error: boolean;
  empty: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {loading ? (
        <Text style={styles.muted}>{t("settings.host.skills.catalog.loading")}</Text>
      ) : null}
      {error ? (
        <Text style={settingsStyles.rowError}>{t("settings.host.skills.library.loadFailed")}</Text>
      ) : null}
      {empty ? (
        <Text style={styles.muted}>{t("settings.host.skills.catalog.noResults")}</Text>
      ) : null}
    </>
  );
}

function LibraryRow({
  item,
  prompt,
  open,
  instructions,
  busy,
  onView,
  onAdd,
  onRemove,
}: {
  item: AgentSkillCatalogItem;
  prompt?: string;
  open: boolean;
  instructions: string | null;
  busy: boolean;
  onView(item: AgentSkillCatalogItem): Promise<void>;
  onAdd(item: AgentSkillCatalogItem): Promise<void>;
  onRemove(item: AgentSkillCatalogItem): Promise<void>;
}) {
  const { t } = useTranslation();
  const handleView = useCallback(() => void onView(item), [item, onView]);
  const handleToggle = useCallback(
    () => void (item.installed ? onRemove(item) : onAdd(item)),
    [item, onAdd, onRemove],
  );
  return (
    <View style={[styles.row, prompt && styles.starter]} testID={`skill-library-row-${item.name}`}>
      <View style={[styles.rowTop, prompt && styles.starterTop]}>
        <View style={styles.rowText}>
          <Text style={styles.name}>{prompt ?? item.name}</Text>
          <Text style={styles.muted}>{prompt ? item.name : item.description}</Text>
          {item.library?.needsHermes ? (
            <Text style={styles.muted}>{t("settings.host.skills.library.needsHermes")}</Text>
          ) : null}
        </View>
        <View style={styles.rowActions}>
          <Button size="sm" variant="ghost" onPress={handleView}>
            {t(open ? "settings.host.skills.library.hide" : "settings.host.skills.library.view")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onPress={handleToggle}
            accessibilityLabel={`${t(item.installed ? "settings.host.skills.actions.remove" : "settings.host.skills.library.add")} ${item.name}`}
            disabled={busy}
            testID={`skill-library-${item.installed ? "remove" : "add"}-${item.name}`}
          >
            {t(
              item.installed
                ? "settings.host.skills.actions.remove"
                : "settings.host.skills.library.add",
            )}
          </Button>
        </View>
      </View>
      {open && instructions !== null ? (
        <ScrollView style={styles.instructionsScroll} nestedScrollEnabled>
          <Text selectable style={styles.instructions}>
            {instructions}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  starters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[3],
  },
  starter: {
    flexGrow: 1,
    flexBasis: 215,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
  },
  starterTop: { flexDirection: "column", alignItems: "stretch" },
  body: { gap: theme.spacing[3] },
  tabs: { flexDirection: "row", gap: theme.spacing[2] },
  list: { maxHeight: 480, flexGrow: 0 },
  listContent: { gap: theme.spacing[4], paddingBottom: theme.spacing[2] },
  category: { gap: theme.spacing[2] },
  categoryName: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    textTransform: "capitalize",
  },
  row: {
    padding: theme.spacing[2],
    gap: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  rowTop: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  rowText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  rowActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  instructionsScroll: { maxHeight: 320, flexGrow: 0 },
  instructions: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
