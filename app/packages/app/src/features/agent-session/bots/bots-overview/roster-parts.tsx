import { useCallback, useContext, useMemo } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import OctagonAlert from "lucide-react-native/icons/octagon-alert";
import { useBotsStrings, type BotsT } from "../kit/strings";
import { controlIconSize } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import type { BotsProject, Dot } from "../model";
import { BotRosterMore } from "../roster-menu";
import { BotRosterActionsContext } from "../roster-menu/roster-context";
import { useChordsStyles } from "../styles";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import type { HubItem, HubReason } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { formatNextRun, type BotRowFacts } from "./row-facts-model";
import { FactsRevealed } from "./row-highlight";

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
  const { t } = useBotsStrings();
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
function factsLine(t: BotsT, facts: BotRowFacts | undefined): string | null {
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

export function reasonText(t: BotsT, item: HubItem): string | null {
  if (item.status?.note) return item.status.note;
  if (item.reason === "approval") return t("Waiting for your approval");
  if (item.reason === "failed") return t("Last run failed");
  if (item.reason === "working") return t("Working on it");
  return null;
}

export function actionLabel(t: BotsT, item: HubItem): string {
  if (item.reason === "approval") return t("Review");
  if (item.reason === "failed") return t("See what happened");
  return t("Open");
}

/** The state the status icon draws for a reason, where no Bots list status says more. */
export function hubStatusBucket(reason: HubReason): SidebarStateBucket | null {
  if (reason === "approval") return "needs_input";
  if (reason === "failed") return "failed";
  return reason === "working" ? "running" : null;
}

/** What the status icon cannot say on its own, written out: an approval or a failed run. */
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
  // Such as "Offline", which no icon says.
  if (item.status?.note) return <Text style={hubStyles.reasonNote}>{text}</Text>;
  return null;
}

function stopText(t: BotsT, stop: BotRowFacts["budgetStop"]): string | null {
  if (!stop) return null;
  const limit =
    stop.reason === "reported_cost" ? t("your cost limit") : t("your running-time limit");
  if (stop.state === "stopped") return t("Stopped at {{limit}}", { limit });
  if (stop.state === "requested") return t("Stopping at {{limit}}", { limit });
  return t("Reached {{limit}}; the stop was refused", { limit });
}

export function FactsText({ dotId, facts }: { dotId: string; facts?: BotRowFacts }) {
  const { t } = useBotsStrings();
  const revealed = useContext(FactsRevealed);
  const stop = stopText(t, facts?.budgetStop ?? null);
  const text = [stop, factsLine(t, facts)].filter(Boolean).join(" · ") || null;
  if (!text) return null;
  const over = Boolean(facts?.cost?.overWarning) || Boolean(stop);
  // A warning or a paused schedule never waits for a highlight. The rest keeps its line while
  // hidden, so the list does not move under the pointer.
  const shown = revealed || over || facts?.schedule.kind === "paused";
  return (
    <Text
      style={[over ? hubStyles.factsWarning : hubStyles.facts, !shown && hubStyles.factsAtRest]}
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
  const { t } = useBotsStrings();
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
 * The per-Bot menu (R12, R11): schedule pause or resume, Projects, Edit settings.
 * The same menu serves the hero, the grid cards and the compact list, so a Bot has one set of actions.
 */
export function BotMenu({
  dot,
  dotId,
  name,
  editDot,
  facts,
  projects,
  assignProject,
  toggleSchedule,
}: {
  /** With the list's actions at hand, the Bot gets the same menu as its row. */
  dot?: Dot;
  dotId: string;
  name: string;
  editDot(id: string): void;
  facts?: BotRowFacts;
  projects?: readonly BotsProject[];
  assignProject?: AssignProject;
  toggleSchedule?(dotId: string, paused: boolean): void;
}) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const edit = useCallback(() => editDot(dotId), [editDot, dotId]);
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
  const roster = useContext(BotRosterActionsContext);
  if (roster && dot) {
    return (
      <BotRosterMore
        dot={dot}
        actions={roster}
        triggerStyle={styles.botRowMenu}
        icon={rowMenuIcon}
        editSettings={edit}
      />
    );
  }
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
