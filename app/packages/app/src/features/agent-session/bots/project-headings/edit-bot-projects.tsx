import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { SettingsSection } from "@/components/settings";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { assignProjectBot } from "../actions";
import type { BotsProject, DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";
import { addBotToNewProject } from "./model";

const PROJECT_LIMIT = 64;
const NAME_LIMIT = 160;

function ProjectRow({
  project,
  member,
  change,
}: {
  project: BotsProject;
  member: boolean;
  change(projectId: string, assigned: boolean): void;
}) {
  const { t } = useTranslation();
  const name = project.name.trim() || t("Untitled project");
  const toggle = useCallback((value: boolean) => change(project.id, value), [change, project.id]);
  return (
    <View style={styles.row}>
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      <Switch
        accessibilityLabel={t("botsHeadings.inProject", { name })}
        value={member}
        onValueChange={toggle}
      />
    </View>
  );
}

function NewProject({ full, create }: { full: boolean; create(name: string): boolean }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  // The input keeps its own text; a new key empties it after the project is added.
  const [round, setRound] = useState(0);
  const submit = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed || !create(trimmed)) return;
    setName("");
    setRound((value) => value + 1);
  }, [create, name]);
  if (full) return <Text style={styles.muted}>{t("botsHeadings.limit")}</Text>;
  return (
    <View style={styles.add}>
      <View style={styles.addField}>
        <Field label={t("botsHeadings.newProject")}>
          <FormTextInput
            key={round}
            accessibilityLabel={t("botsHeadings.newProject")}
            initialValue=""
            maxLength={NAME_LIMIT}
            onChangeText={setName}
            onSubmitEditing={submit}
            testID="bots-new-project-name"
          />
        </Field>
      </View>
      <Button
        size="sm"
        variant="outline"
        onPress={submit}
        disabled={!name.trim()}
        testID="bots-new-project-add"
      >
        {t("botsHeadings.add")}
      </Button>
    </View>
  );
}

/**
 * Edit Bot > Projects: which headings the bot sits under on the Bots list. It writes the same
 * membership the hub's bot menu and the project's settings write.
 */
export function EditBotProjects({
  dotId,
  data,
  change,
  createId,
  inline = false,
}: {
  dotId: string;
  data: DotsData;
  change(update: (data: DotsData) => DotsData): boolean;
  createId(): string;
  inline?: boolean;
}) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const projects = data.projects ?? [];
  const assign = useCallback(
    (projectId: string, assigned: boolean) => {
      change((current) => assignProjectBot(current, projectId, dotId, assigned));
    },
    [change, dotId],
  );
  const create = useCallback(
    (name: string) => {
      const projectId = createId();
      return change((current) => addBotToNewProject(current, { projectId, name, dotId }));
    },
    [change, createId, dotId],
  );
  // A project's Coordinator belongs to that project already and is never one of its members.
  if (coordinatedProject(data, dotId)) return null;
  const fields = (
    <View style={styles.body}>
      {projects.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          member={project.dotIds.includes(dotId)}
          change={assign}
        />
      ))}
      <NewProject full={projects.length >= PROJECT_LIMIT} create={create} />
      <Text style={styles.muted}>{t("botsHeadings.hint")}</Text>
    </View>
  );
  if (inline) {
    return (
      <SettingsSection title={t("Projects")} testID="bot-settings-projects">
        {fields}
      </SettingsSection>
    );
  }
  const joined = projects
    .filter((project) => project.dotIds.includes(dotId))
    .map((project) => project.name.trim() || t("Untitled project"));
  return (
    <SettingsDisclosureRow
      title={t("Projects")}
      description={joined.length ? joined.join(", ") : t("botsHeadings.none")}
      testID="bot-settings-projects"
    >
      <RetainedPanelActivity active={visible}>
        {fields}
      </RetainedPanelActivity>
    </SettingsDisclosureRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  name: { flexShrink: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  add: { flexDirection: "row", alignItems: "flex-end", gap: theme.spacing[2], flexWrap: "wrap" },
  addField: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
}));
