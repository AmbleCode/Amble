import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ManagerProposalEdit } from "@getpaseo/protocol/manager";
import { managerStyles as styles } from "./styles";
import { ManagerTaskOutput } from "./task-output";

/** The host's prospective placement is reviewable metadata, not an existing filesystem root. */
export function ManagerProposalScope({
  proposal,
  outputControl,
}: {
  proposal: ManagerProposalEdit;
  outputControl?: ReactNode;
}) {
  const { t } = useTranslation();
  if (!proposal.newProject) return null;
  const outputProject = proposal.projects.find(
    (project) =>
      project.hostId === proposal.output.hostId &&
      project.projectId === proposal.output.projectId &&
      project.workspaceId === proposal.output.workspaceId,
  );
  return (
    <View style={styles.stack} testID="manager-new-project-scope">
      <Text style={styles.title}>
        {t("manager.newProject")}: {proposal.newProject.name}
      </Text>
      <Text style={styles.muted}>{proposal.newProject.purpose}</Text>
      <View style={styles.summaryGroup}>
        <Text style={styles.metadataLine}>
          <Text style={styles.metadataLabel}>{t("manager.computer")}: </Text>
          {outputProject?.hostName ?? proposal.output.hostId}
        </Text>
        <Text style={styles.metadataLine}>
          <Text style={styles.metadataLabel}>{t("manager.plannedWorkspace")}: </Text>
          {proposal.output.workspaceId}
        </Text>
        {outputControl == null ? (
          <ManagerTaskOutput path={proposal.output.path} newProject />
        ) : null}
      </View>
      {outputControl ?? null}
      <Text style={styles.muted}>{t("manager.newProjectApproval")}</Text>
    </View>
  );
}
