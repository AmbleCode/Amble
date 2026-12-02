import {
  ManagerProposalEditSchema,
  type ManagerProposalEdit,
  type ManagerTask,
} from "@getpaseo/protocol/manager";
import { canEditManagerProposal } from "./presentation";

type NumberField = keyof ManagerProposalEdit["limits"];
export function openManagerProposalForm(task: ManagerTask) {
  // Do not send the host-owned revision/digest back through the strict edit schema.
  let proposal = ManagerProposalEditSchema.parse(
    Object.fromEntries(
      Object.entries(task.proposal).filter(([key]) => key !== "revision" && key !== "digest"),
    ),
  );
  let limits: Record<NumberField, string> = {
    maxConcurrentWorkers: proposal.limits.maxConcurrentWorkers?.toString() ?? "",
    runningSeconds: proposal.limits.runningSeconds?.toString() ?? "",
    reportedCostUsd: proposal.limits.reportedCostUsd?.toString() ?? "",
  };
  let error: string | null = null;
  let changed = false;
  const listeners = new Set<() => void>();
  let state: {
    proposal: ManagerProposalEdit;
    limits: Record<NumberField, string>;
    error: string | null;
    changed: boolean;
  } = { proposal, limits, error, changed };
  const publish = () => {
    state = { proposal, limits, error, changed };
    listeners.forEach((listener) => listener());
  };
  return {
    expectedRevision: task.revision,
    proposalRevision: task.proposal.revision,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    set(field: "title" | "outcome" | "teamName" | "teamPurpose", value: string) {
      proposal = { ...proposal, [field]: value };
      changed = true;
      publish();
    },
    setOutput(path: string) {
      proposal = { ...proposal, output: { ...proposal.output, path } };
      changed = true;
      publish();
    },
    setLimit(field: NumberField, value: string) {
      limits = { ...limits, [field]: value };
      changed = true;
      publish();
    },
    setResource(stepId: string | "reviewer", provider: string, model: string) {
      proposal =
        stepId === "reviewer"
          ? { ...proposal, reviewer: { ...proposal.reviewer, resource: { provider, model } } }
          : {
              ...proposal,
              steps: proposal.steps.map((step) =>
                step.id === stepId ? { ...step, resource: { provider, model } } : step,
              ),
            };
      changed = true;
      publish();
    },
    submit(current: ManagerTask): ManagerProposalEdit | null {
      if (
        !canEditManagerProposal(task) ||
        !canEditManagerProposal(current) ||
        current.revision !== task.revision ||
        current.proposal.digest !== task.proposal.digest
      ) {
        error = "MANAGER_REVISION_CONFLICT";
        publish();
        return null;
      }
      const numeric = Object.fromEntries(
        Object.entries(limits).map(([key, value]) => [
          key,
          value.trim() === "" ? null : Number(value),
        ]),
      );
      const parsed = ManagerProposalEditSchema.safeParse({ ...proposal, limits: numeric });
      error = parsed.success ? null : "MANAGER_INVALID_REQUEST";
      publish();
      return parsed.success ? parsed.data : null;
    },
  };
}
