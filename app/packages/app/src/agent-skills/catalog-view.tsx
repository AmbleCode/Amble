import { useCallback, useMemo, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import type { AgentSkillCatalogDetail, AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import { getProviderIcon } from "@/components/provider-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { HostConfigurationPreflight } from "@/features/safety/configuration-preflight";
import { HostSkillEffectiveness } from "@/features/agent-learning/skill-effectiveness";

const ThemedChevronDown = withUnistyles(ChevronDown, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

interface CatalogProps {
  serverId?: string;
  visible?: boolean;
  computerName: string;
  connected: boolean;
  supported: boolean;
  projectSupported: boolean;
  canManage: boolean;
  pendingEdit: boolean;
  search: string;
  sharedSearch?: boolean;
  onSearch(value: string): void;
  searchInput: RefObject<EditingTextInputHandle | null>;
  providerFilter: string | null;
  onProviderFilter(value: string | null): void;
  providers: string[];
  groups: [string, AgentSkillCatalogItem[]][];
  shownCount: number;
  totalCount: number;
  loading: boolean;
  loadError: boolean;
  selectedKey: string | null;
  onSelect(item: AgentSkillCatalogItem): void;
  onRefresh(): void;
  onResetFilters(): void;
  detail: AgentSkillCatalogDetail | null;
  draft: string;
  onDraft(value: string): void;
  editing: boolean;
  conflicted: boolean;
  busy: boolean;
  error: string | null;
  onBeginEdit(): void;
  onCancelEdit(): void;
  onReload(): void;
  onSave(): void;
  onRemove(): void;
}

function unavailableMessage(props: CatalogProps, t: TFunction): string | null {
  if (!props.connected)
    return t(
      props.pendingEdit
        ? "settings.host.skills.catalog.offlineDraft"
        : "settings.host.skills.catalog.offline",
    );
  if (!props.supported) return t("settings.host.skills.catalog.unsupported");
  if (!props.canManage) return t("settings.host.skills.catalog.ownerOnly");
  return null;
}

export function SkillCatalogView(props: CatalogProps) {
  const { t } = useTranslation();
  const unavailable = unavailableMessage(props, t);
  return (
    <SettingsSection title={t("settings.host.skills.catalog.title")}>
      <Text style={styles.scope}>
        {t(
          props.projectSupported
            ? "settings.host.skills.catalog.scopeProjects"
            : "settings.host.skills.catalog.scope",
          { computer: props.computerName },
        )}
      </Text>
      {unavailable !== null ? (
        <Text style={styles.muted}>{unavailable}</Text>
      ) : (
        <View style={styles.layout}>
          <CatalogList {...props} />
          <View style={styles.detailColumn} testID="skill-catalog-detail">
            <CatalogDetail {...props} />
            {props.error ? <Text style={settingsStyles.rowError}>{props.error}</Text> : null}
          </View>
        </View>
      )}
    </SettingsSection>
  );
}

function CatalogList(props: CatalogProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.listColumn}>
      <View style={styles.searchRow}>
        {props.sharedSearch ? null : (
          <SearchField
            value={props.search}
            onChangeText={props.onSearch}
            placeholder={t("settings.host.skills.catalog.search")}
            clearAccessibilityLabel={t("settings.host.skills.catalog.clearSearch")}
            testID="skill-catalog-search"
            inputRef={props.searchInput}
            style={styles.search}
          />
        )}
        <Button size="sm" variant="outline" onPress={props.onRefresh} disabled={props.busy}>
          {t("settings.host.skills.catalog.refresh")}
        </Button>
      </View>
      <View style={styles.filterRow}>
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={t("settings.host.skills.catalog.providerFilter", {
              provider: props.providerFilter ?? t("settings.host.skills.catalog.allProviders"),
            })}
            testID="skill-catalog-provider-filter"
            style={styles.filterTrigger}
          >
            <Text style={styles.name} numberOfLines={1}>
              {props.providerFilter ?? t("settings.host.skills.catalog.allProviders")}
            </Text>
            <ThemedChevronDown size={16} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" width={220}>
            <ProviderFilterItem
              provider={null}
              current={props.providerFilter}
              onSelect={props.onProviderFilter}
            />
            {props.providers.map((provider) => (
              <ProviderFilterItem
                key={provider}
                provider={provider}
                current={props.providerFilter}
                onSelect={props.onProviderFilter}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {!props.loading && !props.loadError ? (
          <Text style={styles.muted} accessibilityLiveRegion="polite" testID="skill-catalog-count">
            {t("settings.host.skills.catalog.resultCount", {
              shown: props.shownCount,
              total: props.totalCount,
            })}
          </Text>
        ) : null}
        {(!props.sharedSearch && props.search.trim()) || props.providerFilter ? (
          <Button
            size="sm"
            variant="outline"
            onPress={props.onResetFilters}
            testID="skill-catalog-reset-filters"
          >
            {t("settings.host.skills.catalog.resetFilters")}
          </Button>
        ) : null}
      </View>
      {props.loading ? (
        <Text style={styles.muted}>{t("settings.host.skills.catalog.loading")}</Text>
      ) : null}
      {props.loadError ? (
        <Text style={settingsStyles.rowError}>{t("settings.host.skills.catalog.loadFailed")}</Text>
      ) : null}
      {!props.loading && !props.loadError && props.shownCount === 0 ? (
        <Text style={styles.muted} testID="skill-catalog-empty">
          {t(
            props.totalCount
              ? "settings.host.skills.catalog.noResults"
              : "settings.host.skills.catalog.empty",
          )}
        </Text>
      ) : null}
      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={t("settings.host.skills.catalog.title")}
        testID="skill-catalog-list-scroll"
      >
        {props.groups.map(([provider, items]) => (
          <View key={provider} style={styles.providerGroup}>
            <SkillProviderHeading provider={provider} />
            {items.map((item) => (
              <CatalogRow
                key={`${item.projectId ?? "computer"}:${item.id}`}
                item={item}
                selected={props.selectedKey === `${item.projectId ?? "computer"}:${item.id}`}
                onSelect={props.onSelect}
              />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function ProviderFilterItem({
  provider,
  current,
  onSelect,
}: {
  provider: string | null;
  current: string | null;
  onSelect(value: string | null): void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(provider), [onSelect, provider]);
  return (
    <DropdownMenuItem
      selected={current === provider}
      onSelect={select}
      testID={provider === null ? "skill-catalog-filter-all" : `skill-catalog-filter-${provider}`}
    >
      {provider ?? t("settings.host.skills.catalog.allProviders")}
    </DropdownMenuItem>
  );
}

function sourceLabel(source: AgentSkillCatalogItem["source"], t: TFunction): string {
  if (source === "lyre") return t("settings.host.skills.catalog.bundled");
  if (source === "project") return t("settings.host.skills.catalog.projectOwned");
  return t("settings.host.skills.catalog.userOwned");
}

function CatalogRow({
  item,
  selected,
  onSelect,
}: {
  item: AgentSkillCatalogItem;
  selected: boolean;
  onSelect(item: AgentSkillCatalogItem): void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(item), [item, onSelect]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  // Row scope and detail source are deliberately separate labels.
  const scope =
    item.scope === "project"
      ? t("settings.host.skills.catalog.projectLabel", {
          project: item.projectName ?? item.projectId ?? "",
        })
      : sourceLabel(item.source === "lyre" ? "lyre" : "user", t);
  return (
    <Pressable
      onPress={select}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      accessibilityLabel={`${item.name}, ${item.description}`}
      testID={`skill-catalog-row-${item.projectId ? `${item.projectId}-` : ""}${item.id}`}
      style={[styles.row, selected && styles.selectedRow]}
    >
      <Text style={styles.name}>{item.name}</Text>
      <Text style={styles.muted} numberOfLines={2}>
        {item.description}
      </Text>
      <Text style={styles.meta}>
        {scope}
        {` · ${t(item.installed ? "settings.host.skills.catalog.installed" : "settings.host.skills.catalog.available")}`}
      </Text>
    </Pressable>
  );
}

function CatalogDetail(props: CatalogProps) {
  const { t } = useTranslation();
  const { detail } = props;
  const preflightSelection = useMemo(
    () => ({ kind: "skill" as const, id: detail?.id ?? "" }),
    [detail?.id],
  );
  if (!detail) return <Text style={styles.muted}>{t("settings.host.skills.catalog.choose")}</Text>;
  return (
    <>
      <Text style={styles.name}>{detail.name}</Text>
      <Text style={styles.muted}>{detail.description}</Text>
      <Text style={styles.meta}>
        {detail.scope === "project"
          ? t("settings.host.skills.catalog.projectLabel", {
              project: detail.projectName ?? detail.projectId ?? "",
            })
          : t("settings.host.skills.catalog.computerLabel", { computer: props.computerName })}
        {" · "}
        {t("settings.host.skills.catalog.detailMeta", {
          source: sourceLabel(detail.source, t),
          providers: detail.providers.join(", "),
        })}
      </Text>
      {props.editing ? (
        <FormTextInput
          key={`${detail.id}:${detail.revision}`}
          initialValue={props.draft}
          onChangeText={props.onDraft}
          multiline
          scrollEnabled
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t("settings.host.skills.catalog.instructions")}
          testID="skill-catalog-editor"
          style={styles.editor}
        />
      ) : (
        <ScrollView
          key={`${detail.projectId ?? "computer"}:${detail.id}`}
          style={styles.instructionsScroll}
          nestedScrollEnabled
          accessibilityLabel={t("settings.host.skills.catalog.instructions")}
          testID="skill-catalog-text-scroll"
        >
          <Text selectable style={styles.instructions} testID="skill-catalog-instructions">
            {detail.content}
          </Text>
        </ScrollView>
      )}
      <Text style={styles.meta}>
        {t("settings.host.skills.catalog.files", {
          files: detail.files.length
            ? detail.files.join(", ")
            : t("settings.host.skills.catalog.none"),
        })}
      </Text>
      {!props.canManage ? (
        <Text style={styles.muted}>{t("settings.host.skills.catalog.readOnlyAccess")}</Text>
      ) : null}
      {detail.source === "lyre" ? (
        <Text style={styles.muted}>{t("settings.host.skills.catalog.managedHint")}</Text>
      ) : null}
      <CatalogActions {...props} detail={detail} />
      {props.serverId && (
        <HostConfigurationPreflight
          serverId={props.serverId}
          projectId={detail.projectId ?? undefined}
          selection={preflightSelection}
          active={props.visible !== false && !props.busy && !props.editing}
        />
      )}
      {props.serverId && detail.projectId && (
        <HostSkillEffectiveness
          serverId={props.serverId}
          projectId={detail.projectId}
          skillId={detail.id}
          active={props.visible !== false && !props.busy && !props.editing}
        />
      )}
    </>
  );
}

function CatalogActions(props: CatalogProps & { detail: AgentSkillCatalogDetail }) {
  const { t } = useTranslation();
  if (props.editing)
    return (
      <View style={styles.actions}>
        <Button size="sm" variant="outline" onPress={props.onCancelEdit} disabled={props.busy}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          size="sm"
          onPress={props.onSave}
          disabled={props.busy || !props.draft.trim()}
          testID="skill-catalog-save"
        >
          {t("settings.host.skills.actions.save")}
        </Button>
        {props.conflicted ? (
          <Button
            size="sm"
            variant="outline"
            onPress={props.onReload}
            disabled={props.busy}
            testID="skill-catalog-reload"
          >
            {t("settings.host.skills.catalog.reload")}
          </Button>
        ) : null}
      </View>
    );
  return (
    <View style={styles.actions}>
      {props.detail.editable && props.canManage ? (
        <Button size="sm" variant="outline" onPress={props.onBeginEdit} testID="skill-catalog-edit">
          {t("settings.host.skills.catalog.edit")}
        </Button>
      ) : null}
      {props.detail.removable && props.canManage ? (
        <Button
          size="sm"
          variant="outline"
          onPress={props.onRemove}
          disabled={props.busy}
          testID="skill-catalog-remove"
        >
          {t("settings.host.skills.actions.remove")}
        </Button>
      ) : null}
    </View>
  );
}

function ProviderIcon({
  provider,
  size,
  color,
}: {
  provider: string;
  size: number;
  color: string;
}) {
  const Icon = getProviderIcon(provider.toLowerCase());
  return <Icon size={size} color={color} />;
}
const ThemedProviderIcon = withUnistyles(ProviderIcon, (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
}));

function SkillProviderHeading({ provider }: { provider: string }) {
  return (
    <View style={styles.providerHeading} testID={`skill-catalog-provider-${provider}`}>
      <ThemedProviderIcon provider={provider} />
      <Text accessibilityRole="header" style={styles.providerName}>
        {provider}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  scope: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[3],
  },
  layout: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: theme.spacing[4],
  },
  listScroll: { maxHeight: 480, flexGrow: 0 },
  listContent: { gap: theme.spacing[4], paddingBottom: theme.spacing[2] },
  providerGroup: { gap: theme.spacing[2] },
  providerHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  providerName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  instructionsScroll: { maxHeight: 400, flexGrow: 0 },
  listColumn: { flexGrow: 2, flexShrink: 1, flexBasis: 340, minWidth: 0, gap: theme.spacing[2] },
  detailColumn: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 300,
    minWidth: 0,
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  searchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  search: { flex: 1, minWidth: 0 },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  filterTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 120,
    maxWidth: "100%",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  row: {
    padding: theme.spacing[2],
    gap: theme.spacing[1],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    minHeight: 56,
  },
  selectedRow: { borderColor: theme.colors.foreground },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  instructions: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, lineHeight: 21 },
  editor: {
    height: 320,
    maxHeight: 400,
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    textAlignVertical: "top",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
