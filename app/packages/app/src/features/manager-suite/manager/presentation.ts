import type { ManagerViewState } from "./state";
import type { ManagerTask } from "@getpaseo/protocol/manager";

const STATUS_KEYS = {
  idle: "manager.loading",
  loading: "manager.loading",
  ready: "manager.title",
  offline: "manager.offline",
  denied: "manager.denied",
  failed: "manager.unavailable",
} as const;
export function managerStatusKey(status: ManagerViewState["status"]) {
  return STATUS_KEYS[status];
}

export function canEditManagerProposal(task: ManagerTask): boolean {
  return !task.delegated && (task.state === "proposed" || task.state === "awaiting_approval");
}
