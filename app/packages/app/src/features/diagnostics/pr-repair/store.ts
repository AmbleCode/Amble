import { create } from "zustand";
import type { Assignment, Feedback, RepairItem } from "./model";

export interface RepairDraft {
  selected: string[];
  agentId: string | null;
  records: Record<string, RepairItem>;
  toolsEnabled: boolean;
  issues: Feedback[];
  issueReadStatus: "idle" | "loading" | "ready" | "denied" | "failedLoad";
  issuesDenied: boolean;
  selectedIssues: string[];
  draftTask: DraftTaskReceipt | null;
  draftTaskHistory: DraftTaskReceipt[];
}
export interface DraftTaskReceipt {
  messageId: string;
  agentId: string;
  outcome: "pending" | "sent" | "rejected" | "unknown";
}
export const EMPTY_REPAIR_DRAFT: RepairDraft = {
  selected: [],
  agentId: null,
  records: {},
  toolsEnabled: false,
  issues: [],
  issueReadStatus: "idle",
  issuesDenied: false,
  selectedIssues: [],
  draftTask: null,
  draftTaskHistory: [],
};

/** Session-local, like workspace drafts. No client, credential, transcript or import-time I/O. */
export const useRepairStore = create<{
  scopes: Record<string, RepairDraft>;
  edit(key: string, change: (draft: RepairDraft) => RepairDraft): void;
}>((set) => ({
  scopes: {},
  edit: (key, change) =>
    set((state) => ({
      scopes: { ...state.scopes, [key]: change(state.scopes[key] ?? EMPTY_REPAIR_DRAFT) },
    })),
}));

export function reserveFeedback(key: string, items: Feedback[], assignment: Assignment): void {
  useRepairStore.getState().edit(key, (draft) => ({
    ...draft,
    selected: draft.selected.filter((id) => !items.some((item) => item.id === id)),
    records: {
      ...draft.records,
      ...Object.fromEntries(
        items.map((feedback) => [
          feedback.id,
          {
            feedback,
            status: "assigned",
            attempts: [...(draft.records[feedback.id]?.attempts ?? []), assignment],
          },
        ]),
      ),
    },
  }));
}

export function settleFeedback(
  key: string,
  messageId: string,
  delivery: "confirmed" | "rejected" | "unknown",
): void {
  useRepairStore.getState().edit(key, (draft) => {
    const reopened: string[] = [];
    const records = Object.fromEntries(
      Object.entries(draft.records).map(([id, item]) => {
        const last = item.attempts.at(-1);
        const reopen =
          delivery === "rejected" &&
          last?.messageId === messageId &&
          last.delivery !== "confirmed" &&
          item.status === "assigned";
        if (reopen) reopened.push(id);
        return [
          id,
          {
            ...item,
            status: reopen ? "open" : item.status,
            attempts: item.attempts.map((attempt) =>
              attempt.messageId === messageId && attempt.delivery !== "confirmed"
                ? { ...attempt, delivery }
                : attempt,
            ),
          },
        ];
      }),
    );
    return { ...draft, records, selected: [...new Set([...draft.selected, ...reopened])] };
  });
}
