import { BotsModelBindingSchema, type DotsData, type BotsModelBinding } from "./model";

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
