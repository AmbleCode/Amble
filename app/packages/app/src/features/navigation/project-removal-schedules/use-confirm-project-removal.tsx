import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { confirmSharedProjectRemoval } from "@/features/conversations/workspace-share/close/index";
import { getCurrentProjectRemoveReadiness } from "@/projects/project-remove";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog, type ConfirmDialogInput } from "@/utils/confirm-dialog";
import {
  applyScheduleChange,
  checkProjectSchedules,
  type AffectedHost,
  type ScheduleChange,
} from "./actions";
import { ProjectRemovalSchedulesSheet, type RemovalChoice } from "./sheet";

interface ConfirmProjectRemovalInput {
  projectName: string;
  hosts: readonly { serverId: string; projectId: string }[];
  /** The ordinary removal prompt, used when no schedule is affected. */
  dialog: ConfirmDialogInput;
  /** The prompt names work at risk, so it is asked even when the schedule sheet follows. */
  askFirst?: boolean;
}

interface SheetState {
  projectName: string;
  hosts: AffectedHost[];
  unchecked: boolean;
  pending: ScheduleChange["kind"] | null;
  failedNames: string[];
}

function getClient(serverId: string) {
  return getHostRuntimeStore().getClient(serverId);
}

function getScope(serverId: string) {
  const session = useSessionStore.getState().sessions[serverId];
  return {
    projects: [...(session?.projects.values() ?? [])],
    workspaces: [...(session?.workspaces.values() ?? [])],
  };
}

function getHostName(serverId: string) {
  const host = getHostRuntimeStore()
    .getHosts()
    .find((candidate) => candidate.serverId === serverId);
  return host?.label || serverId;
}

/**
 * The confirmation step of project removal. It resolves true when the caller should go on to
 * remove the project, after any schedule change the person chose has been saved. Render
 * `scheduleSheet` next to the control that starts the removal.
 */
export function useConfirmProjectRemoval(): {
  confirmRemoval: (input: ConfirmProjectRemovalInput) => Promise<boolean>;
  scheduleSheet: ReactElement | null;
} {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  const finish = useCallback((confirmed: boolean) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    busyRef.current = false;
    if (mountedRef.current) setSheet(null);
    resolve?.(confirmed);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      finish(false);
    };
  }, [finish]);

  const askToRemove = useCallback(
    async ({ projectName, hosts, dialog, askFirst }: ConfirmProjectRemovalInput) => {
      // A computer that cannot remove the project must not have its schedules changed. The
      // caller reports why after the ordinary prompt.
      const readiness = getCurrentProjectRemoveReadiness({ hosts });
      if (
        readiness.kind !== "ready" ||
        readiness.targets.some((target) => !getClient(target.serverId))
      ) {
        return confirmDialog(dialog);
      }
      if (resolveRef.current) return false;
      const check = await checkProjectSchedules({
        targets: readiness.targets,
        getClient,
        getScope,
        getHostName,
      });
      if (!mountedRef.current || resolveRef.current) return false;
      if (check.hosts.length === 0) {
        return confirmDialog(
          check.unchecked
            ? {
                ...dialog,
                message: `${dialog.message}\n\n${t("projectRemovalSchedules.checkFailed")}`,
              }
            : dialog,
        );
      }
      if (askFirst && !(await confirmDialog(dialog))) return false;
      if (!mountedRef.current || resolveRef.current) return false;
      return new Promise<boolean>((resolve) => {
        resolveRef.current = resolve;
        setSheet({ projectName, ...check, pending: null, failedNames: [] });
      });
    },
    [t],
  );

  // Asked last, because a yes here ends the sharing of the project's chats.
  const confirmRemoval = useCallback(
    async (input: ConfirmProjectRemovalInput) =>
      (await askToRemove(input)) && (await confirmSharedProjectRemoval(input.hosts)),
    [askToRemove],
  );

  const save = useCallback(
    async (current: SheetState, change: ScheduleChange) => {
      busyRef.current = true;
      setSheet({ ...current, pending: change.kind, failedNames: [] });
      const { remaining, failedNames } = await applyScheduleChange({
        hosts: current.hosts,
        change,
        getClient,
      });
      // The sheet went away while saving: leave the project in place.
      if (!mountedRef.current) return;
      if (remaining.length === 0) {
        finish(true);
        return;
      }
      busyRef.current = false;
      setSheet({ ...current, hosts: remaining, pending: null, failedNames });
    },
    [finish],
  );

  const handleChoose = useCallback(
    (choice: RemovalChoice) => {
      if (!sheet || busyRef.current) return;
      if (choice.kind === "keep") finish(true);
      else void save(sheet, choice);
    },
    [finish, save, sheet],
  );

  const handleCancel = useCallback(() => {
    if (!busyRef.current) finish(false);
  }, [finish]);

  return {
    confirmRemoval,
    scheduleSheet: sheet ? (
      <ProjectRemovalSchedulesSheet {...sheet} onChoose={handleChoose} onCancel={handleCancel} />
    ) : null,
  };
}
