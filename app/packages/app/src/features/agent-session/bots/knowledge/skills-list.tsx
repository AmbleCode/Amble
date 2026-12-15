// The Skills page of a Bot: the skills saved on its computer (and in its project), to look through,
// search and delete. Nothing is made or approved here; a Bot suggests a skill in chat and the
// person saves it there. Delete is the existing catalog removal (revision checked, with the same
// conflict and Amble-managed paths as Settings > AI agents > Skills).
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { useAgentSkills } from "@/agent-skills/use-agent-skills";
import { useSkillCatalog } from "@/agent-skills/use-skill-catalog";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useBotsKnowledgeText } from "./strings";
import { styles } from "./styles";
import type { BotsKnowledgeTarget } from "./model";

/** Computer-wide skills, plus those of this conversation's project. Only what can be removed or edited. */
export function visibleSkills(
  items: readonly AgentSkillCatalogItem[],
  projectId: string | null | undefined,
  search: string,
): AgentSkillCatalogItem[] {
  const term = search.trim().toLocaleLowerCase();
  return items.filter(
    (item) =>
      (item.removable || item.editable) &&
      (item.scope === "computer" || (!!projectId && item.projectId === projectId)) &&
      (!term ||
        `${item.name} ${item.description} ${item.source}`.toLocaleLowerCase().includes(term)),
  );
}

/** The skill a Bot's approved suggestion was applied to, matched by its saved receipt. */
export function savedFromSuggestion(
  item: AgentSkillCatalogItem,
  proposals: readonly BotLearningProposal[],
): boolean {
  return proposals.some(
    (proposal) =>
      proposal.appliedSkill?.id === item.id &&
      (proposal.appliedSkill.projectId ?? null) === (item.projectId ?? null),
  );
}

export function BotsSkillsList({
  target,
  botName,
  computerName,
  proposals,
  disabled,
}: {
  target: BotsKnowledgeTarget;
  botName: string;
  computerName: string;
  proposals: readonly BotLearningProposal[];
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const k = useBotsKnowledgeText();
  const { client, canManage, supported, query } = useSkillCatalog(target.serverId);
  const managed = useAgentSkills(target.serverId);
  const projectId = useSessionStore(
    (state) => state.sessions[target.serverId]?.workspaces.get(target.workspaceId)?.projectId,
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refetch = query.refetch;
  const items = useMemo(
    () => visibleSkills(query.data ?? [], projectId, search),
    [query.data, projectId, search],
  );
  const remove = useCallback(
    async (item: AgentSkillCatalogItem) => {
      if (!client || busy || !canManage || !item.removable) return;
      const managedSkill = item.source === "lyre";
      const confirmed = await confirmDialog({
        title: t("settings.host.skills.catalog.removeTitle", { name: item.name }),
        message: removalMessage(item, computerName, t),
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
          const chosen =
            status.selection.mode === "all" ? status.available : status.selection.skills;
          const selection = {
            mode: "custom" as const,
            skills: chosen.filter((name) => name !== item.name),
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
            item.id,
            item.revision,
            item.projectId,
          );
          if (result.status === "conflict") {
            setError(t("settings.host.skills.catalog.removeConflict"));
            await refetch();
            return;
          }
        }
        await refetch();
      } catch {
        setError(t("settings.host.skills.catalog.removeFailed"));
      } finally {
        setBusy(false);
      }
    },
    [client, busy, canManage, computerName, managed, refetch, t],
  );
  return (
    <SettingsSection title={k("skillsTitle")} info={k("skillsHint", { bot: botName })}>
      <Field label={k("skillsSearch")}>
        <FormTextInput
          accessibilityLabel={k("skillsSearch")}
          initialValue={search}
          onChangeText={setSearch}
          maxLength={200}
        />
      </Field>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {!supported || !canManage ? (
        <Text style={styles.muted}>{k("skillsUnavailable")}</Text>
      ) : query.isLoading && !query.data ? (
        <Text style={styles.muted}>{k("skillsLoading")}</Text>
      ) : items.length === 0 ? (
        <Text style={styles.muted}>
          {search.trim() ? k("skillsNoMatch") : k("skillsEmpty", { bot: botName })}
        </Text>
      ) : (
        items.map((item) => (
          <SkillRow
            key={`${item.projectId ?? "computer"}:${item.id}`}
            item={item}
            botName={botName}
            fromSuggestion={savedFromSuggestion(item, proposals)}
            disabled={disabled || busy}
            onDelete={remove}
          />
        ))
      )}
    </SettingsSection>
  );
}

function SkillRow({
  item,
  botName,
  fromSuggestion,
  disabled,
  onDelete,
}: {
  item: AgentSkillCatalogItem;
  botName: string;
  fromSuggestion: boolean;
  disabled: boolean;
  onDelete(item: AgentSkillCatalogItem): Promise<void>;
}) {
  const k = useBotsKnowledgeText();
  const { t } = useTranslation();
  const remove = useCallback(() => void onDelete(item), [onDelete, item]);
  const place =
    item.scope === "project" ? (item.projectName ?? item.projectId ?? "") : k("skillsOnComputer");
  return (
    <View style={styles.record} testID="saved-skill">
      <Text selectable style={styles.text}>
        {item.name}
      </Text>
      <View style={styles.row}>
        <StatusBadge label={place} variant="muted" />
        {item.source === "lyre" && <StatusBadge label={k("skillsManaged")} variant="muted" />}
      </View>
      {!!item.description && (
        <Text selectable numberOfLines={3} style={styles.muted}>
          {item.description}
        </Text>
      )}
      {fromSuggestion && <Text style={styles.muted}>{k("skillSavedFrom", { bot: botName })}</Text>}
      {item.removable && (
        <View style={styles.row}>
          <Button
            variant="outline"
            disabled={disabled}
            accessibilityLabel={`${t("settings.host.skills.actions.remove")}: ${item.name}`}
            onPress={remove}
          >
            {t("settings.host.skills.actions.remove")}
          </Button>
        </View>
      )}
    </View>
  );
}

function removalMessage(
  item: AgentSkillCatalogItem,
  computer: string,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (item.source === "lyre")
    return t("settings.host.skills.catalog.removeManagedEffect", { name: item.name, computer });
  if (item.scope === "project")
    return t("settings.host.skills.catalog.removeProjectEffect", {
      name: item.name,
      project: item.projectName ?? item.projectId ?? "",
      computer,
    });
  return t("settings.host.skills.catalog.removeUserEffect", { name: item.name, computer });
}
