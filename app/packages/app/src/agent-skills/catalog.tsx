import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { View } from "react-native";
import type { AgentSkillCatalogDetail, AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { confirmDialog } from "@/utils/confirm-dialog";
import { SetupImportHostSection } from "@/features/knowledge-and-memory/setup-import";
import { settingsStyles } from "@/styles/settings";
import { useAgentSkills } from "./use-agent-skills";
import { useSkillCatalog } from "./use-skill-catalog";
import { SkillCatalogView } from "./catalog-view";

export function SkillCatalogSection(props: {
  serverId: string;
  computerName: string;
  search?: string;
}) {
  return (
    <>
      <SkillCatalogOwner {...props} />
      {props.search === undefined ? (
        <View style={settingsStyles.section}>
          <SetupImportHostSection {...props} />
        </View>
      ) : null}
    </>
  );
}

function SkillCatalogOwner({
  serverId,
  computerName,
  search: sharedSearch,
}: {
  serverId: string;
  computerName: string;
  search?: string;
}) {
  const { t } = useTranslation();
  const { visible, client, connected, supported, projectSupported, canManage, query } =
    useSkillCatalog(serverId);
  const managed = useAgentSkills(serverId);
  const [localSearch, setSearch] = useState("");
  const search = sharedSearch ?? localSearch;
  const [providerFilter, setProviderFilter] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgentSkillCatalogDetail | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingEdit = useRef(false);
  const searchInput = useRef<EditingTextInputHandle>(null);
  const lastDetailRequest = useRef<string | null>(null);
  pendingEdit.current = editing && detail !== null && draft !== detail.content;
  const refresh = query.refetch;
  const selectedKey =
    selectedId === null ? null : `${selectedProjectId ?? "computer"}:${selectedId}`;
  const providers = useMemo(
    () =>
      [...new Set((query.data ?? []).flatMap((item) => item.providers))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [query.data],
  );
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (query.data ?? []).filter(
      (item) =>
        (!providerFilter || item.providers.includes(providerFilter)) &&
        (!term ||
          [
            item.name,
            item.description,
            item.source,
            item.projectName ?? "",
            ...item.providers,
          ].some((value) => value.toLowerCase().includes(term))),
    );
  }, [providerFilter, query.data, search]);

  const groups = useMemo(() => {
    const grouped = new Map<string, AgentSkillCatalogItem[]>();
    for (const item of rows) {
      const label = [...new Set(item.providers)].sort().join(", ") || "Supported agents";
      const group = grouped.get(label) ?? [];
      group.push(item);
      grouped.set(label, group);
    }
    return [...grouped].sort(([a], [b]) => a.localeCompare(b));
  }, [rows]);

  useEffect(() => {
    if (!visible) return;
    const requestKey = `${serverId}:${selectedProjectId ?? "computer"}:${
      selectedId ?? ""
    }:${reloadKey}`;
    const keepDraft = pendingEdit.current && lastDetailRequest.current === requestKey;
    lastDetailRequest.current = requestKey;
    if (keepDraft) return;
    setDetail(null);
    if (!selectedId || !client) {
      return;
    }
    let active = true;
    setError(null);
    void client.readAgentSkillCatalogEntry(selectedId, selectedProjectId ?? undefined).then(
      (value) => {
        if (!active) return undefined;
        setDetail(value);
        setDraft(value?.content ?? "");
        setEditing(false);
        setConflicted(false);
        if (!value) setError(t("settings.host.skills.catalog.missing"));
        return undefined;
      },
      () => {
        if (active) setError(t("settings.host.skills.catalog.loadFailed"));
      },
    );
    return () => {
      active = false;
    };
  }, [visible, client, reloadKey, selectedId, selectedProjectId, serverId, t]);

  const select = useCallback(
    (item: AgentSkillCatalogItem) => {
      if (busy || (item.id === selectedId && (item.projectId ?? null) === selectedProjectId))
        return;
      if (editing && draft !== detail?.content) {
        setError(t("settings.host.skills.catalog.unsavedDraft"));
        return;
      }
      setDetail(null);
      setError(null);
      setEditing(false);
      setConflicted(false);
      setSelectedId(item.id);
      setSelectedProjectId(item.projectId ?? null);
    },
    [busy, detail, draft, editing, selectedId, selectedProjectId, t],
  );

  const refreshCatalog = useCallback(() => {
    if (busy) return;
    if (editing && draft !== detail?.content) {
      setError(t("settings.host.skills.catalog.unsavedDraft"));
      return;
    }
    setError(null);
    setReloadKey((value) => value + 1);
    void refresh();
  }, [busy, detail, draft, editing, refresh, t]);

  const save = useCallback(async () => {
    if (!client || !connected || !detail || busy || !canManage || !detail.editable) return;
    setBusy(true);
    setError(null);
    try {
      const result = await client.saveAgentSkillCatalogEntry(
        detail.id,
        draft,
        detail.revision,
        detail.projectId,
      );
      if (result.status === "conflict") {
        setError(t("settings.host.skills.catalog.conflict"));
        setConflicted(true);
        return;
      }
      setDetail(result.detail);
      setDraft(result.detail?.content ?? "");
      setEditing(false);
      setConflicted(false);
      await refresh();
    } catch {
      setError(t("settings.host.skills.catalog.saveFailed"));
    } finally {
      setBusy(false);
    }
  }, [busy, canManage, client, connected, detail, draft, refresh, t]);

  const remove = useCallback(async () => {
    if (!client || !detail || busy || !canManage || !detail.removable) return;
    const managedSkill = detail.source === "lyre";
    const confirmed = await confirmDialog({
      title: t("settings.host.skills.catalog.removeTitle", { name: detail.name }),
      message: removalMessage(detail, computerName, t),
      confirmLabel: t("settings.host.skills.actions.remove"),
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      if (managedSkill) {
        const status = managed.status;
        if (!status) throw new Error("SKILL_CATALOG_STATUS_UNAVAILABLE");
        const chosen = status.selection.mode === "all" ? status.available : status.selection.skills;
        const selection = {
          mode: "custom" as const,
          skills: chosen.filter((name) => name !== detail.name),
        };
        const attempt = await managed.saveSelection(selection);
        if (attempt.confirmationRequired) {
          const names = attempt.confirmationRequired.removals;
          const exact = await confirmDialog({
            title: t("settings.host.skills.removeTitle"),
            message: t("settings.host.skills.removeMessage", { skills: names.join(", ") }),
            confirmLabel: t("settings.host.skills.actions.remove"),
            destructive: true,
          });
          if (!exact) return;
          const retry = await managed.saveSelection(selection, names);
          if (retry.confirmationRequired) throw new Error("SKILL_CATALOG_CHANGED");
        }
        await managed.refresh();
      } else {
        const result = await client.removeAgentSkillCatalogEntry(
          detail.id,
          detail.revision,
          detail.projectId,
        );
        if (result.status === "conflict") {
          setError(t("settings.host.skills.catalog.removeConflict"));
          return;
        }
      }
      setSelectedId(null);
      setSelectedProjectId(null);
      setDetail(null);
      await refresh();
    } catch {
      setError(t("settings.host.skills.catalog.removeFailed"));
    } finally {
      setBusy(false);
    }
  }, [busy, canManage, client, computerName, detail, managed, refresh, t]);

  const resetFilters = useCallback(() => {
    searchInput.current?.replaceText("");
    setSearch("");
    setProviderFilter(null);
  }, []);
  const beginEdit = useCallback(() => setEditing(true), []);
  const cancelEdit = useCallback(() => {
    if (!detail) return;
    setDraft(detail.content);
    setEditing(false);
    if (conflicted) setReloadKey((value) => value + 1);
  }, [conflicted, detail]);
  const reloadDetail = useCallback(() => {
    setEditing(false);
    setReloadKey((value) => value + 1);
  }, []);
  const saveDetail = useCallback(() => {
    void save();
  }, [save]);
  const removeDetail = useCallback(() => {
    void remove();
  }, [remove]);

  return (
    <SkillCatalogView
      serverId={serverId}
      visible={visible}
      computerName={computerName}
      connected={connected}
      supported={supported}
      projectSupported={projectSupported}
      canManage={canManage}
      pendingEdit={pendingEdit.current}
      search={search}
      sharedSearch={sharedSearch !== undefined}
      onSearch={setSearch}
      searchInput={searchInput}
      providerFilter={providerFilter}
      onProviderFilter={setProviderFilter}
      providers={providers}
      groups={groups}
      shownCount={rows.length}
      totalCount={query.data?.length ?? 0}
      loading={query.isLoading}
      loadError={Boolean(query.error)}
      selectedKey={selectedKey}
      onSelect={select}
      onRefresh={refreshCatalog}
      onResetFilters={resetFilters}
      detail={detail}
      draft={draft}
      onDraft={setDraft}
      editing={editing}
      conflicted={conflicted}
      busy={busy}
      error={error}
      onBeginEdit={beginEdit}
      onCancelEdit={cancelEdit}
      onReload={reloadDetail}
      onSave={saveDetail}
      onRemove={removeDetail}
    />
  );
}

function removalMessage(detail: AgentSkillCatalogDetail, computer: string, t: TFunction): string {
  if (detail.source === "lyre") {
    return t("settings.host.skills.catalog.removeManagedEffect", { name: detail.name, computer });
  }
  if (detail.scope === "project") {
    return t("settings.host.skills.catalog.removeProjectEffect", {
      name: detail.name,
      project: detail.projectName ?? detail.projectId ?? "",
      computer,
    });
  }
  return t("settings.host.skills.catalog.removeUserEffect", { name: detail.name, computer });
}
