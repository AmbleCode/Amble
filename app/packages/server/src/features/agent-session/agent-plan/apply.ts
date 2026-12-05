import { createHash } from "node:crypto";
import {
  assertDeveloperSourceAccess,
  readExplorerFile,
  writeExplorerFile,
  type ExplorerFileWriteResult,
  type WriteFileParams,
} from "../../../server/file-explorer/service.js";
import { assertPlanApproval, type AgentPlanApproval } from "./approval.js";
import { AGENT_PLAN_CODES, AgentPlanError, type AgentPlan } from "./plan.js";

export interface AgentPlanAppliedChange {
  readonly changeId: string;
  readonly path: string;
  readonly revision: string;
  readonly modifiedAt: string;
  readonly size: number;
}

export interface AgentPlanApplyResult {
  readonly applied: readonly AgentPlanAppliedChange[];
}

export interface ApplyAgentPlanOptions {
  readonly root: string;
  readonly plan: AgentPlan;
  readonly approval: AgentPlanApproval;
  /** Host-owned `workspace.write` check; re-run by the scoped writer before each write. */
  readonly authorize: () => Promise<boolean>;
  /**
   * Revision-bound writer. Defaults to the stateless `writeExplorerFile`. Callers
   * that want checkpoint capture pass a bound `FileCheckpoints.write`.
   */
  readonly writer?: (input: WriteFileParams) => Promise<ExplorerFileWriteResult>;
}

/**
 * Apply an approved plan through the existing revision-bound scoped writer.
 *
 * The plan's `beforeRevision` is the sha256 hex digest of `beforeContent`. Apply
 * re-reads each file and requires both the content and that digest to match, so a
 * file changed after review cannot be overwritten. Commands are refused: executing
 * them needs a separate supervised boundary.
 */
export async function applyAgentPlan(
  options: ApplyAgentPlanOptions,
): Promise<AgentPlanApplyResult> {
  const { root, plan, approval, authorize } = options;
  if (typeof authorize !== "function")
    throw new AgentPlanError(
      AGENT_PLAN_CODES.applyFailed,
      "Applying a reviewed plan requires an explicit authorization check.",
    );
  assertPlanApproval(plan, approval);
  if (plan.commands.length > 0)
    throw new AgentPlanError(
      AGENT_PLAN_CODES.applyFailed,
      "This plan includes commands that require a separate supervised execution boundary.",
    );

  const writer = options.writer ?? writeExplorerFile;
  const applied: AgentPlanAppliedChange[] = [];
  for (const change of plan.changes) {
    try {
      await assertDeveloperSourceAccess({ root, relativePath: change.path });
    } catch {
      throw new AgentPlanError(
        AGENT_PLAN_CODES.applyFailed,
        "A planned file is outside the editable developer source scope.",
      );
    }

    const current = await readExplorerFile({ root, relativePath: change.path }).catch(() => null);
    if (!current)
      throw new AgentPlanError(AGENT_PLAN_CODES.applyFailed, "A planned file could not be read.");
    if (current.kind !== "text" || current.content === undefined)
      throw new AgentPlanError(
        AGENT_PLAN_CODES.applyFailed,
        "A planned file is not editable text.",
      );

    const beforeDigest = createHash("sha256").update(current.content).digest("hex");
    if (current.content !== change.beforeContent || beforeDigest !== change.beforeRevision)
      throw new AgentPlanError(
        AGENT_PLAN_CODES.scopeChanged,
        "A planned file changed after the plan was created. Review the plan again.",
      );

    const result = await writer({
      root,
      relativePath: change.path,
      content: change.afterContent,
      expectedModifiedAt: current.modifiedAt,
      expectedRevision: current.revision,
      authorizeWrite: authorize,
    });
    if (result.status === "conflict")
      throw new AgentPlanError(
        AGENT_PLAN_CODES.scopeChanged,
        "A planned file changed after the plan was created. Review the plan again.",
      );
    if (result.status !== "written")
      throw new AgentPlanError(
        AGENT_PLAN_CODES.applyFailed,
        "The approved plan could not be applied safely.",
      );

    applied.push({
      changeId: change.id,
      path: current.path,
      revision: result.revision,
      modifiedAt: result.modifiedAt,
      size: result.size,
    });
  }

  return { applied };
}
