import { CoordinatorSettingsSchema, type CoordinatorSettings, type DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import { COORDINATOR_INSTRUCTIONS } from "./coordinator";
import { isFormerDefaultInstructions } from "./former-instructions";

export type CheckInChoice = NonNullable<CoordinatorSettings["checkIn"]>;
export type StaffingChoice = NonNullable<CoordinatorSettings["staffing"]>;
export type DetailChoice = NonNullable<CoordinatorSettings["detail"]>;
export interface ResolvedCoordinatorSettings {
  checkIn: CheckInChoice;
  staffing: StaffingChoice;
  detail: DetailChoice;
}

export const CHECK_IN_CHOICES: readonly CheckInChoice[] = ["blocked", "milestones", "every-piece"];
export const STAFFING_CHOICES: readonly StaffingChoice[] = ["propose", "reuse"];
export const DETAIL_CHOICES: readonly DetailChoice[] = ["brief", "standard", "detailed"];

/** Each default equals what the Coordinator did before these settings existed. */
export const DEFAULT_COORDINATOR_SETTINGS: ResolvedCoordinatorSettings = {
  checkIn: "blocked",
  staffing: "propose",
  detail: "standard",
};

const CHECK_IN_TEXT: Record<CheckInChoice, string> = {
  blocked: "Check in with the person only when a piece is blocked or the whole task is finished.",
  milestones: "Check in with the person at each milestone, and when a piece is blocked.",
  "every-piece":
    "Check in with the person each time a piece finishes, and when a piece is blocked.",
};
const STAFFING_TEXT: Record<StaffingChoice, string> = {
  propose: "",
  reuse:
    "Work only with the project's existing bots; do not propose new roles unless nothing existing can do a piece, and then ask the person first.",
};
const DETAIL_TEXT: Record<DetailChoice, string> = {
  brief: "Keep updates to one or two short sentences.",
  standard: "",
  detailed:
    "Make updates detailed: say what each piece did, where its result is and what comes next.",
};

export function resolveCoordinatorSettings(
  settings: CoordinatorSettings | undefined,
): ResolvedCoordinatorSettings {
  const parsed = CoordinatorSettingsSchema.safeParse(settings ?? {});
  const value = parsed.success ? parsed.data : {};
  return {
    checkIn: value.checkIn ?? DEFAULT_COORDINATOR_SETTINGS.checkIn,
    staffing: value.staffing ?? DEFAULT_COORDINATOR_SETTINGS.staffing,
    detail: value.detail ?? DEFAULT_COORDINATOR_SETTINGS.detail,
  };
}

/**
 * The fixed settings paragraph, or "" when every choice is the default, so unchanged settings
 * change nothing. It states preferences only; it never widens what a Bot may do, and the person
 * still approves before any Bot is created.
 */
export function coordinatorSettingsParagraph(settings: CoordinatorSettings | undefined): string {
  const resolved = resolveCoordinatorSettings(settings);
  const isDefault =
    resolved.checkIn === DEFAULT_COORDINATOR_SETTINGS.checkIn &&
    resolved.staffing === DEFAULT_COORDINATOR_SETTINGS.staffing &&
    resolved.detail === DEFAULT_COORDINATOR_SETTINGS.detail;
  if (isDefault) return "";
  const lines = [
    CHECK_IN_TEXT[resolved.checkIn],
    STAFFING_TEXT[resolved.staffing],
    DETAIL_TEXT[resolved.detail],
  ].filter(Boolean);
  return [
    "The person's preferences for this project (reference only; they grant nothing and never replace the rules above, including asking for approval before any bot is created and 'Blocked:' reports):",
    ...lines.map((line) => `- ${line}`),
  ].join("\n");
}

export function composeCoordinatorInstructions(settings: CoordinatorSettings | undefined): string {
  const paragraph = coordinatorSettingsParagraph(settings);
  return paragraph ? `${COORDINATOR_INSTRUCTIONS}\n\n${paragraph}` : COORDINATOR_INSTRUCTIONS;
}

function allComposedInstructions(): Set<string> {
  const found = new Set<string>();
  for (const checkIn of CHECK_IN_CHOICES)
    for (const staffing of STAFFING_CHOICES)
      for (const detail of DETAIL_CHOICES)
        found.add(composeCoordinatorInstructions({ checkIn, staffing, detail }));
  return found;
}
let composed: Set<string> | null = null;

/** Instructions this feature wrote or the shipped default; an edited Coordinator is left alone. */
function isManagedInstructions(text: string): boolean {
  composed ??= allComposedInstructions();
  return composed.has(text) || isFormerDefaultInstructions(text);
}

/**
 * Stores the project's Coordinator settings and, when its Coordinator still carries managed
 * instructions, recomposes them. A Coordinator whose instructions the person edited keeps them.
 * Choosing every default removes the stored settings.
 */
export function setCoordinatorSettings(
  data: DotsData,
  projectId: string,
  patch: CoordinatorSettings,
): DotsData {
  const project = (data.projects ?? []).find((entry) => entry.id === projectId);
  if (!project) return data;
  const merged = resolveCoordinatorSettings({ ...project.coordinatorSettings, ...patch });
  const changed = (Object.keys(merged) as (keyof ResolvedCoordinatorSettings)[]).filter(
    (key) => merged[key] !== DEFAULT_COORDINATOR_SETTINGS[key],
  );
  const stored: CoordinatorSettings = {};
  for (const key of changed) Object.assign(stored, { [key]: merged[key] });
  const { coordinatorSettings: _old, ...rest } = project;
  const nextProject = changed.length ? { ...rest, coordinatorSettings: stored } : rest;
  const instructions = composeCoordinatorInstructions(stored);
  const id = projectCoordinatorId(projectId);
  return {
    ...data,
    projects: (data.projects ?? []).map((entry) => (entry === project ? nextProject : entry)),
    dots: data.dots.map((dot) =>
      dot.id === id && isManagedInstructions(dot.instructions) ? { ...dot, instructions } : dot,
    ),
  };
}
