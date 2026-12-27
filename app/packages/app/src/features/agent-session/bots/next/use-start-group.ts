// Starting a group of Bots from Home or the Bots list: the same Bots' team chat is opened rather
// than made a second time.
import { useCallback } from "react";
import { useBotsStrings } from "../kit/strings";
import type { DotsData } from "../model";
import { startGroup } from "./new-group";

export function useStartGroupChat(
  data: DotsData,
  openRoom: (projectId: string) => void,
  notify: (message: string) => void,
) {
  const { t } = useBotsStrings();
  return useCallback(
    (botIds: readonly string[]) => {
      const existing = data.projects?.find(
        (project) =>
          project.dotIds.length === botIds.length &&
          botIds.every((id) => project.dotIds.includes(id)),
      );
      try {
        openRoom(existing?.id ?? startGroup(botIds));
      } catch {
        notify(t("Could not start this group. Nothing changed. DOTS_GROUP_UNSAVED"));
      }
    },
    [data.projects, openRoom, notify, t],
  );
}
