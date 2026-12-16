import { useMemo, useRef } from "react";
import { useBotsStrings } from "../kit/strings";
import { useOptionalToast } from "@/contexts/toast-api-context";
import type { DotsWorkspaceActions } from "../dot-home";
import type { Dot, DotsData } from "../model";
import { exportBotPackage } from "./export-bot";
import { RENAME_MAX_LENGTH, type BotRosterActions } from "./types";

type RosterOwners = Pick<DotsWorkspaceActions, "change" | "confirm" | "deleteSpecialist"> & {
  newTask?(dotId: string): void;
};

/**
 * Builds the roster menu's actions from owners that already exist: the workspace's `selectDot`
 * and `editDot`, the Bots data owner's `change`, and the same confirm-then-delete path the bot's
 * own settings use (`deleteSpecialist` revokes grants first and may refuse).
 */
export function useBotRosterActions({
  data,
  owners,
  selectDot,
  editDot,
}: {
  data: DotsData;
  owners: RosterOwners;
  selectDot(id: string): void;
  editDot(id: string): void;
}): BotRosterActions {
  const { t } = useBotsStrings();
  const toast = useOptionalToast();
  const removing = useRef(false);
  const latest = useRef({ data, owners, selectDot, editDot, t, toast });
  latest.current = { data, owners, selectDot, editDot, t, toast };
  return useMemo(() => {
    const dotOf = (id: string): Dot | undefined =>
      latest.current.data.dots.find((d) => d.id === id);
    return {
      open: (id) => latest.current.selectDot(id),
      newTask: (id) => {
        latest.current.selectDot(id);
        latest.current.owners.newTask?.(id);
      },
      rename: (id, name) => {
        const next = name.trim().slice(0, RENAME_MAX_LENGTH);
        if (!next) return;
        latest.current.owners.change((current) => ({
          ...current,
          dots: current.dots.map((dot) => (dot.id === id ? { ...dot, name: next } : dot)),
        }));
      },
      changePet: (id) => latest.current.editDot(id),
      exportBot: (id) => {
        const dot = dotOf(id);
        if (!dot) return;
        exportBotPackage(dot, latest.current.data).catch(() => {
          const { t: translate, toast: notify } = latest.current;
          notify?.error(translate("Could not export this bot. DOTS_BOT_EXPORT_FAILED"));
        });
      },
      remove: (id) => {
        const dot = dotOf(id);
        if (!dot || removing.current) return;
        removing.current = true;
        void (async () => {
          const { t: translate, owners: owner, toast: notify } = latest.current;
          try {
            const confirmed = await owner.confirm({
              title: translate("botsActions.deleteSpecialistTitle"),
              message: translate("botsActions.deleteSpecialistMessage"),
              confirmLabel: translate("botsActions.deleteSpecialistConfirm"),
              destructive: true,
            });
            if (!confirmed) return;
            // Deleting the local row without the host removal would leave schedules behind.
            if (!owner.deleteSpecialist) throw new Error("DOTS_HOST_UNAVAILABLE");
            await owner.deleteSpecialist(dot);
          } catch {
            notify?.error(translate("botsActions.deleteSpecialistFailed"));
          } finally {
            removing.current = false;
          }
        })();
      },
    };
  }, []);
}
