import { createHash } from "node:crypto";
import type { ManagerProposal } from "@getpaseo/protocol/manager";
import type { ManagerPeerTerminal } from "../manager-peer-execution/index.js";
import { ManagerError } from "./errors.js";

/** Bounded task-only status context; never native identities, credentials or provider error text. */
export function managerDependencyContext(
  steps: ManagerProposal["steps"],
  terminals: readonly (Pick<ManagerPeerTerminal, "stepId"> & {
    terminal: Pick<ManagerPeerTerminal["terminal"], "kind">;
  })[],
): string {
  const text = terminals.length
    ? JSON.stringify(
        terminals.map((entry) => {
          const step = steps.find((candidate) => candidate.id === entry.stepId);
          if (!step) throw new ManagerError("MANAGER_SCOPE_INVALID");
          return { stepId: step.id, title: step.title, status: entry.terminal.kind };
        }),
      )
    : "";
  if (text.length > 64000) throw new ManagerError("MANAGER_INVALID_REQUEST");
  return text;
}

export function managerDispatchContextDigest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** The Queue objective stays immutable; this exact additional context is part of the committed user prompt. */
export function managerExecutionDispatchPrompt(prompt: string, context: string): string {
  return context ? `${prompt}\n\nApproved dependency observations:\n${context}` : prompt;
}
