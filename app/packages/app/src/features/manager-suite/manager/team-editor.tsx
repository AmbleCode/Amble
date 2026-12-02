import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ManagerTeamEditSchema, type ManagerTeam } from "@getpaseo/protocol/manager";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { generateDraftId } from "@/stores/draft-keys";
import { ManagerResourceField, ManagerTextField } from "./fields";
import type { ManagerView } from "./state";
import { managerStyles as styles } from "./styles";

export function ManagerTeamEditor({
  team,
  view,
  serverId,
  visible,
  onClose,
  canAct,
}: {
  team: ManagerTeam;
  view: ManagerView;
  serverId: string;
  visible: boolean;
  onClose(): void;
  canAct: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => ({
    id: team.id,
    name: team.name,
    purpose: team.purpose,
    scope: team.scope,
    members: team.members,
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const header = useMemo(() => ({ title: t("manager.team") }), [t]);
  const editMember = useCallback(
    (id: string, changes: Partial<ManagerTeam["members"][number]>) =>
      setDraft((value) => ({
        ...value,
        members: value.members.map((member) =>
          member.id === id ? Object.assign({}, member, changes) : member,
        ),
      })),
    [],
  );
  const actions = useMemo(
    () => ({
      name: (name: string) => setDraft((value) => ({ ...value, name })),
      purpose: (purpose: string) => setDraft((value) => ({ ...value, purpose })),
      add: () =>
        setDraft((value) => ({
          ...value,
          members: [
            ...value.members,
            {
              id: generateDraftId(),
              role: "",
              purpose: "",
              resource: { provider: "", model: "" },
              placements: [],
            },
          ],
        })),
    }),
    [],
  );
  const members = useMemo(
    () =>
      draft.members.map((member) => ({
        member,
        role: (role: string) => editMember(member.id, { role }),
        purpose: (purpose: string) => editMember(member.id, { purpose }),
        resource: (provider: string, model: string) =>
          editMember(member.id, { resource: { provider, model } }),
      })),
    [draft.members, editMember],
  );
  const save = useCallback(async () => {
    const snapshot = view.getState().snapshot;
    if (!snapshot || pending) return;
    if (snapshot.teams.find((entry) => entry.id === team.id)?.revision !== team.revision) {
      setError("MANAGER_REVISION_CONFLICT");
      return;
    }
    const parsed = ManagerTeamEditSchema.safeParse(draft);
    if (!parsed.success) {
      setError("MANAGER_INVALID_REQUEST");
      return;
    }
    setPending(true);
    const saved = await view.request(
      {
        action: "saveTeam",
        managerId: snapshot.manager.id,
        team: parsed.data,
        expectedRevision: team.revision,
      },
      generateDraftId(),
    );
    setPending(false);
    if (saved) onClose();
  }, [draft, onClose, pending, team.id, team.revision, view]);
  const footer = useMemo(
    () => (
      <Button variant="default" disabled={!canAct || pending} onPress={save}>
        {t("manager.saveTeam")}
      </Button>
    ),
    [canAct, pending, save, t],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={onClose} header={header} footer={footer}>
      <ManagerTextField label={t("manager.teamName")} text={draft.name} onChange={actions.name} />
      <ManagerTextField
        label={t("manager.teamPurpose")}
        text={draft.purpose}
        onChange={actions.purpose}
        multiline
      />
      {members.map(({ member, role, purpose, resource }) => (
        <View style={styles.card} key={member.id}>
          <ManagerTextField label={t("manager.role")} text={member.role} onChange={role} />
          <ManagerTextField
            label={t("manager.purpose")}
            text={member.purpose}
            onChange={purpose}
            multiline
          />
          <ManagerResourceField
            serverId={serverId}
            value={member.resource}
            onChange={resource}
            disabled={!canAct}
          />
        </View>
      ))}
      <Button
        size="sm"
        variant="outline"
        disabled={!canAct || draft.members.length >= 100}
        onPress={actions.add}
      >
        {t("manager.addSpecialist")}
      </Button>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t(
            error === "MANAGER_REVISION_CONFLICT" ? "manager.revisionConflict" : "manager.invalid",
          )}{" "}
          ({error})
        </Text>
      ) : null}
    </AdaptiveModalSheet>
  );
}
