import { BotsModelBindingSchema, type Dot, type DotsData, type BotsModelBinding } from "./model";
import { coordinatedProject } from "./project-board/model";

/**
 * Whether this Bot keeps the Model and Amble profile defaults in its settings. An ordinary Bot's
 * model and profile are chosen in its composer, from the chat's computer, so a saved default is
 * left on disk and not applied. A project's Coordinator has no model picker in its composer, and a
 * connected (AG-UI) Bot is that connection, so both keep theirs.
 */
export function keepsBotModelSetting(
  data: Pick<DotsData, "projects">,
  dot: Pick<Dot, "id" | "modelBinding">,
): boolean {
  if (dot.modelBinding?.provider.startsWith("ag-ui-")) return true;
  return coordinatedProject(data as DotsData, dot.id) !== null;
}

export function selectBotsModel(
  data: DotsData,
  dotId: string,
  binding: BotsModelBinding | null,
): DotsData {
  const validated = binding ? BotsModelBindingSchema.parse(binding) : null;
  if (!data.dots.some((dot) => dot.id === dotId)) return data;
  return {
    ...data,
    dots: data.dots.map((dot) =>
      dot.id === dotId
        ? {
            ...dot,
            modelBinding: validated,
            ...(validated ? { profileBinding: null } : {}),
          }
        : dot,
    ),
  };
}

/** A completed preparation cannot navigate over a newer specialist/model selection. */
export function botsModelSelectionKey(data: DotsData): string {
  const dot = data.dots.find((entry) => entry.id === data.selectedDotId);
  return JSON.stringify([
    data.tab,
    data.selectedDotId,
    data.selectedPageId,
    dot ? (data.taskSources?.[dot.id] ?? "") : "",
    dot?.modelBinding ?? null,
    dot?.profileBinding ?? null,
  ]);
}
