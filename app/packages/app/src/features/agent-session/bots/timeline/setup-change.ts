// A Bot's suggested setup change. Adapted from the idea of paseo-bots' proposed changes (MIT,
// Copyright (c) 2026 Ondrej Rehacek; full notice: legal/licenses/paseo-bots-MIT.txt). Modified by
// Amble: one change per card, applied only by the person.
import { z } from "zod";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { addBotsProject, assignProjectBot, editBotsProject, removeBotsProject } from "../actions";
import type { BotsProject, DotsData } from "../model";
import { botsToolLeaf, unwrapBotsToolResult } from "./model";

export const isBotsSetupTool = (name: string) => botsToolLeaf(name) === "suggest_setup_change";

const name = z.string().min(1).max(160);
const members = z.array(name).max(64);
const instructions = z.string().max(8000);
const ChangeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create_team"),
    name,
    members,
    instructions: instructions.optional(),
  }),
  z.object({
    type: z.literal("update_team"),
    team: name,
    name: name.optional(),
    addMembers: members.optional(),
    removeMembers: members.optional(),
    instructions: instructions.optional(),
  }),
  z.object({ type: z.literal("delete_team"), team: name }),
  z.object({ type: z.literal("set_skill"), skill: name, enabled: z.boolean() }),
  z.object({
    type: z.literal("set_new_bot_model"),
    provider: z.string().min(1).max(80),
    model: z.string().min(1).max(160),
  }),
]);
const SuggestionSchema = z.object({
  kind: z.literal("setup_suggestion"),
  change: ChangeSchema,
  reason: z.string().max(500),
});

export type BotsSetupSuggestion = z.infer<typeof SuggestionSchema>;
export type BotsSetupChange = BotsSetupSuggestion["change"];
export type BotsTeamChange = Extract<
  BotsSetupChange,
  { type: "create_team" | "update_team" | "delete_team" }
>;

/** The change a `suggest_setup_change` call put forward. */
export function botsSetupSuggestion(call: {
  toolName: string;
  status: string;
  detail?: ToolCallDetail;
}): BotsSetupSuggestion | null {
  if (!isBotsSetupTool(call.toolName) || call.status !== "completed") return null;
  if (call.detail?.type !== "unknown") return null;
  const parsed = SuggestionSchema.safeParse(unwrapBotsToolResult(call.detail.output));
  return parsed.success ? parsed.data : null;
}

export type TeamPlan =
  /** It cannot be applied as written. */
  | {
      state: "problem";
      problem: "unknownBot" | "unknownTeam" | "teamExists" | "teamLimit";
      name: string;
    }
  | { state: "done" }
  | {
      state: "ready";
      data: DotsData;
      /** The team whose shared instructions change, and what they become. */
      projectId: string;
      instructions?: string;
    };

const same = (left: string, right: string) =>
  left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();

/** A name two rows share picks neither, so a card never changes the wrong one. */
function only<T extends { name: string }>(rows: readonly T[], wanted: string): T | null {
  const found = rows.filter((row) => same(row.name, wanted));
  return found.length === 1 ? found[0]! : null;
}

function botIds(data: DotsData, names: readonly string[]): { ids: string[] } | { missing: string } {
  const ids: string[] = [];
  for (const wanted of names) {
    const bot = only(data.dots, wanted);
    if (!bot) return { missing: wanted };
    ids.push(bot.id);
  }
  return { ids };
}

interface TeamEdit {
  projectId: string;
  data: DotsData;
  name: string;
  add: readonly string[];
  remove: readonly string[];
  instructions?: string;
}

function editTeam(
  source: DotsData,
  texts: Readonly<Record<string, string>>,
  edit: TeamEdit,
): TeamPlan {
  const added = botIds(source, edit.add);
  if ("missing" in added) return { state: "problem", problem: "unknownBot", name: added.missing };
  const removed = botIds(source, edit.remove);
  if ("missing" in removed)
    return { state: "problem", problem: "unknownBot", name: removed.missing };
  let data = editBotsProject(edit.data, edit.projectId, { name: edit.name });
  for (const id of added.ids) data = assignProjectBot(data, edit.projectId, id, true);
  for (const id of removed.ids) data = assignProjectBot(data, edit.projectId, id, false);
  const before = source.projects?.find((project) => project.id === edit.projectId);
  const after = data.projects?.find((project) => project.id === edit.projectId);
  const textSame =
    edit.instructions === undefined || (texts[edit.projectId] ?? "") === edit.instructions;
  if (before && textSame && JSON.stringify(before) === JSON.stringify(after))
    return { state: "done" };
  return {
    state: "ready",
    data,
    projectId: edit.projectId,
    ...(edit.instructions === undefined ? {} : { instructions: edit.instructions }),
  };
}

function planCreate(
  data: DotsData,
  texts: Readonly<Record<string, string>>,
  change: Extract<BotsTeamChange, { type: "create_team" }>,
  newId: string,
): TeamPlan {
  const projects: readonly BotsProject[] = data.projects ?? [];
  const existing = only(projects, change.name);
  const wanted = botIds(data, change.members);
  if ("missing" in wanted) return { state: "problem", problem: "unknownBot", name: wanted.missing };
  if (existing) {
    const made =
      wanted.ids.every((id) => existing.dotIds.includes(id)) &&
      (change.instructions === undefined || texts[existing.id] === change.instructions);
    return made
      ? { state: "done" }
      : { state: "problem", problem: "teamExists", name: change.name };
  }
  if (projects.length >= 64) return { state: "problem", problem: "teamLimit", name: change.name };
  // Creating a team does not move the person's selection to it.
  const created = {
    ...addBotsProject(data, newId),
    selectedProjectId: data.selectedProjectId,
  };
  return editTeam(data, texts, {
    projectId: newId,
    data: created,
    name: change.name,
    add: change.members,
    remove: [],
    instructions: change.instructions,
  });
}

/** What applying a team change to this device would do, without doing it. */
export function planTeamChange(input: {
  data: DotsData;
  teamInstructions: Readonly<Record<string, string>>;
  change: BotsTeamChange;
  newId: string;
}): TeamPlan {
  const { data, change, teamInstructions: texts } = input;
  if (change.type === "create_team") return planCreate(data, texts, change, input.newId);
  const projects: readonly BotsProject[] = data.projects ?? [];
  const renamed = change.type === "update_team" ? change.name : undefined;
  const team = only(projects, change.team) ?? (renamed ? only(projects, renamed) : null);
  if (change.type === "delete_team") {
    // Gone already is done; two teams sharing the name are not, and neither is picked.
    if (!team)
      return projects.some((project) => same(project.name, change.team))
        ? { state: "problem", problem: "unknownTeam", name: change.team }
        : { state: "done" };
    return { state: "ready", data: removeBotsProject(data, team.id), projectId: team.id };
  }
  if (!team) return { state: "problem", problem: "unknownTeam", name: change.team };
  return editTeam(data, texts, {
    projectId: team.id,
    data,
    name: change.name ?? team.name,
    add: change.addMembers ?? [],
    remove: change.removeMembers ?? [],
    instructions: change.instructions,
  });
}
