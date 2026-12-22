import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useTranslation } from "react-i18next";
import type { ManagerProjectContext } from "@getpaseo/protocol/manager";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import {
  groupManagerProjectContexts,
  type ManagerProjectContextGroup,
} from "./project-context-groups";
import { managerStyles as styles } from "./styles";

function WorkspaceContext({
  context,
  multiple,
  projectLabel,
  canAct,
  onEdit,
}: {
  context: ManagerProjectContext;
  multiple: boolean;
  projectLabel: string;
  canAct: boolean;
  onEdit(context: ManagerProjectContext): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const workspaceName = useSessionStore((state) => {
    for (const session of Object.values(state.sessions)) {
      if (session.serverInfo?.serverId !== context.hostId) continue;
      const workspace = session.workspaces.get(context.workspaceId);
      if (workspace?.projectId === context.projectId)
        return workspace.title || workspace.name || context.workspaceId;
    }
    return context.workspaceId;
  });
  const edit = useCallback(() => onEdit(context), [context, onEdit]);
  return (
    <Button
      size={compact ? "md" : "sm"}
      variant="ghost"
      style={styles.projectContextButton}
      textStyle={styles.taskTitleText}
      accessibilityLabel={`${projectLabel}${multiple ? ` · ${workspaceName}` : ""} · ${t(
        "manager.projectContext",
      )}`}
      onPress={edit}
      disabled={!canAct}
    >
      {multiple ? workspaceName : t("manager.projectContext")}
    </Button>
  );
}

function ProjectContextDrawer({
  group,
  hostId,
  canAct,
  onEdit,
}: {
  group: ManagerProjectContextGroup;
  hostId: string;
  canAct: boolean;
  onEdit(context: ManagerProjectContext): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  const project = group.contexts[0]!;
  const label = `${project.name}${
    project.hostId !== hostId ? ` · ${project.hostName ?? project.hostId}` : ""
  }`;
  const multiple = group.contexts.length > 1;
  return (
    <View style={styles.projectDrawer}>
      <Button
        size={compact ? "md" : "sm"}
        variant="ghost"
        style={styles.projectContextButton}
        textStyle={styles.projectDrawerTitle}
        leftIcon={expanded ? ChevronDown : ChevronRight}
        accessibilityLabel={label}
        accessibilityState={expansion}
        onPress={toggle}
      >
        {label}
      </Button>
      {expanded ? (
        <View style={styles.projectDrawerContents}>
          {multiple ? <Text style={styles.muted}>{t("manager.projectContext")}</Text> : null}
          {group.contexts.map((context) => (
            <WorkspaceContext
              key={context.workspaceId}
              context={context}
              multiple={multiple}
              projectLabel={label}
              canAct={canAct}
              onEdit={onEdit}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function ManagerProjectContexts({
  projects,
  hostId,
  canAct,
  onEdit,
}: {
  projects: ManagerProjectContext[];
  hostId: string;
  canAct: boolean;
  onEdit(context: ManagerProjectContext): void;
}) {
  const groups = useMemo(() => groupManagerProjectContexts(projects), [projects]);
  return (
    <View style={styles.contextEntries}>
      {groups.map((group) => (
        <ProjectContextDrawer
          key={group.key}
          group={group}
          hostId={hostId}
          canAct={canAct}
          onEdit={onEdit}
        />
      ))}
    </View>
  );
}
