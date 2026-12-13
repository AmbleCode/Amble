import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { MoreHorizontal, TriangleAlert, OctagonAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { controlIconSize } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import type { BotsProject } from "../model";
import { useChordsStyles } from "../styles";
import type { HubItem } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { formatNextRun, type BotRowFacts } from "./row-facts-model";

const rowMenuIcon = <MoreHorizontal size={controlIconSize.sm} />;

export const ApprovalIcon = withUnistyles(TriangleAlert, (theme) => ({
  color: theme.colors.statusWarning,
}));
export const FailedIcon = withUnistyles(OctagonAlert, (theme) => ({
  color: theme.colors.statusDanger,
}));

const PROJECTS_PAGE_ID = "projects";

export type AssignProject = (dotId: string, projectId: string, assigned: boolean) => void;

function ProjectMenuItem({
  dotId,
  project,
  assignProject,
}: {
  dotId: string;
  project: BotsProject;
  assignProject: AssignProject;
}) {
  const { t } = useTranslation();
  const member = project.dotIds.includes(dotId);
  const select = useCallback(
    () => assignProject(dotId, project.id, !member),
    [assignProject, dotId, project.id, member],
  );
  return (
    <DropdownMenuItem onSelect={select}>
      {member
        ? t("Remove from {{project}}", { project: project.name })
        : t("Add to {{project}}", { project: project.name })}
    </DropdownMenuItem>
  );
}

function ProjectMenuItems({
  dotId,
  projects,
  assignProject,
}: {
  dotId: string;
  projects: readonly BotsProject[];
  assignProject: AssignProject;
}) {
  return (
    <>
      {projects.map((project) => (
        <ProjectMenuItem
          key={project.id}
          dotId={dotId}
          project={project}
          assignProject={assignProject}
        />
      ))}
    </>
  );
}

/** One quiet line of facts the host or provider reported; empty parts are left out. */
function factsLine(t: TFunction, facts: BotRowFacts | undefined): string | null {
  if (!facts) return null;
  const parts: string[] = [];
  if (facts.project) parts.push(facts.project);
  if (facts.cost?.amount) parts.push(t("Cost {{amount}} USD", { amount: facts.cost.amount }));
  if (facts.schedule.kind === "active") {
    const next = formatNextRun(facts.schedule.nextRunAt, Date.now());
    parts.push(next ? t("Next run {{time}}", { time: next }) : t("Runs on a schedule"));
  } else if (facts.schedule.kind === "paused") {
    parts.push(t("Schedule paused"));
  } else if (facts.schedule.kind === "multiple") {
    parts.push(t("Several schedules"));
  }
  return parts.length ? parts.join(" · ") : null;
}

export function reasonText(t: TFunction, item: HubItem): string | null {
  if (item.reason === "approval") {
    return t("botsHome.waitingApproval", { defaultValue: "Waiting for your approval" });
  }
  if (item.reason === "failed") {
    return t("botsHome.runFailed", { defaultValue: "Last run failed" });
  }
  if (item.reason === "working") {
    return t("botsHome.working", { defaultValue: "Working on it" });
  }
  return null;
}

export function actionLabel(t: TFunction, item: HubItem): string {
  if (item.reason === "approval") return t("botsHome.review", { defaultValue: "Review" });
  if (item.reason === "failed") return t("botsHome.viewChat", { defaultValue: "View chat" });
  return t("botsHome.open", { defaultValue: "Open" });
}

/** A resting Bot's status, as text and an outlined dot, so it never relies on colour alone. */
export function RestLine({ text }: { text: string }) {
  return (
    <View style={hubStyles.reasonLine}>
      <View style={hubStyles.restDot} />
      <Text style={hubStyles.reasonRest}>{text}</Text>
    </View>
  );
}

export function ReasonLine({ item, text }: { item: HubItem; text: string }) {
  if (item.reason === "approval")
    return (
      <View style={hubStyles.reasonLine}>
        <ApprovalIcon size={14} />
        <Text style={hubStyles.reasonApproval}>{text}</Text>
      </View>
    );
  if (item.reason === "failed")
    return (
      <View style={hubStyles.reasonLine}>
        <FailedIcon size={14} />
        <Text style={hubStyles.reasonFailed}>{text}</Text>
      </View>
    );
  return (
    <View style={hubStyles.reasonLine}>
      <View style={hubStyles.pulse} />
      <Text style={hubStyles.reasonWorking}>{text}</Text>
    </View>
  );
}

function stopText(t: TFunction, stop: BotRowFacts["budgetStop"]): string | null {
  if (!stop) return null;
  const limit =
    stop.reason === "reported_cost" ? t("your cost limit") : t("your running-time limit");
  if (stop.state === "stopped") return t("Stopped at {{limit}}", { limit });
  if (stop.state === "requested") return t("Stopping at {{limit}}", { limit });
  return t("Reached {{limit}}; the stop was refused", { limit });
}

export function FactsText({ dotId, facts }: { dotId: string; facts?: BotRowFacts }) {
  const { t } = useTranslation();
  const stop = stopText(t, facts?.budgetStop ?? null);
  const text = [stop, factsLine(t, facts)].filter(Boolean).join(" · ") || null;
  if (!text) return null;
  const over = Boolean(facts?.cost?.overWarning) || Boolean(stop);
  return (
    <Text
      style={over ? hubStyles.factsWarning : hubStyles.facts}
      numberOfLines={1}
      ellipsizeMode="tail"
      testID={`bot-facts-${dotId}`}
    >
      {facts?.cost?.overWarning ? `${t("Over your cost warning")} · ${text}` : text}
    </Text>
  );
}

function ScheduleMenuItem({
  dotId,
  name,
  facts,
  onToggle,
}: {
  dotId: string;
  name: string;
  facts?: BotRowFacts;
  onToggle?(dotId: string, paused: boolean): void;
}) {
  const { t } = useTranslation();
  const kind = facts?.schedule.kind;
  const paused = kind === "paused";
  const select = useCallback(() => onToggle?.(dotId, !paused), [onToggle, dotId, paused]);
  if (kind !== "active" && kind !== "paused") return null;
  return (
    <DropdownMenuItem onSelect={select}>
      {paused
        ? t("Resume {{name}}'s schedule", { name })
        : t("Pause {{name}}'s schedule", { name })}
    </DropdownMenuItem>
  );
}

/**
 * The per-Bot menu (R12, R11): View workspace, schedule pause or resume, Projects, Edit settings.
 * The same menu serves the hero, the grid cards and the compact list, so a Bot has one set of actions.
 */
export function BotMenu({
  dotId,
  name,
  canViewWorkspace,
  viewWorkspace,
  editDot,
  facts,
  projects,
  assignProject,
  toggleSchedule,
}: {
  dotId: string;
  name: string;
  canViewWorkspace: boolean;
  viewWorkspace?(id: string): void;
  editDot(id: string): void;
  facts?: BotRowFacts;
  projects?: readonly BotsProject[];
  assignProject?: AssignProject;
  toggleSchedule?(dotId: string, paused: boolean): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const edit = useCallback(() => editDot(dotId), [editDot, dotId]);
  const workspace = useCallback(() => viewWorkspace?.(dotId), [viewWorkspace, dotId]);
  const projectPages = useMemo((): MenuPageDefinition[] => {
    if (!assignProject || !projects?.length) return [];
    return [
      {
        id: PROJECTS_PAGE_ID,
        title: t("Projects"),
        content: (
          <ProjectMenuItems dotId={dotId} projects={projects} assignProject={assignProject} />
        ),
      },
    ];
  }, [assignProject, dotId, projects, t]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={t("More actions for {{name}}", { name })}
        style={styles.botRowMenu}
      >
        {rowMenuIcon}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" width={240} pages={projectPages}>
        {canViewWorkspace && (
          <DropdownMenuItem onSelect={workspace} disabled={!viewWorkspace}>
            {t("View {{name}}'s workspace", { name })}
          </DropdownMenuItem>
        )}
        <ScheduleMenuItem dotId={dotId} name={name} facts={facts} onToggle={toggleSchedule} />
        {projectPages.length > 0 && (
          <DropdownMenuSubTrigger id={PROJECTS_PAGE_ID}>
            {t("Projects for {{name}}", { name })}
          </DropdownMenuSubTrigger>
        )}
        <DropdownMenuItem onSelect={edit}>{t("Edit {{name}} settings", { name })}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
