import type { WorkspaceBoardColumn } from "@getpaseo/protocol/workspace-board";

/** UI-only unassigned option. Never collide with a user-authored column id. */
export const WORKSPACE_BOARD_UNASSIGNED_OPTION_ID = "ui:unassigned";

export interface WorkspaceBoardStatusOption {
  id: string;
  value: string;
  label: string;
}

export function workspaceBoardStatusOptions(
  columns: readonly WorkspaceBoardColumn[],
): WorkspaceBoardStatusOption[] {
  return [
    { id: WORKSPACE_BOARD_UNASSIGNED_OPTION_ID, value: "", label: "Unassigned" },
    ...columns.map((column) => ({ id: column.id, value: column.id, label: column.name })),
  ];
}
