import { ManagerTaskSchema, type ManagerTask } from "@getpaseo/protocol/manager";
import { decodeManagerContent, managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import {
  ManagerReviewError,
  type ManagerReviewAuthority,
  type ManagerReviewPorts,
} from "./contracts.js";
import {
  sealManagerReviewInspection,
  sealManagerReviewOutput,
  type ManagerReviewInspectedOutput,
  type ManagerReviewInspectionReceipt,
} from "./inspection.js";
import { readManagerReviewOutputs, checkManagerReviewSources } from "./outputs.js";
import { createManagerReviewPrompt, createManagerReviewRequest } from "./request.js";
import {
  createManagerExecutionReviewPrompt,
  createManagerExecutionReviewRequest,
} from "./request.js";
import type { ManagerReviewExecutionContext } from "./execution-context.js";

export function managerReviewCurrent(authority: ManagerReviewAuthority, signal?: AbortSignal) {
  return async () => {
    if (signal?.aborted || authority.signal?.aborted) throw new ManagerReviewError();
    authority.assertCurrent();
    await authority.recheck();
    authority.assertCurrent();
    if (signal?.aborted || authority.signal?.aborted) throw new ManagerReviewError();
  };
}

/** Internal only: registered execution facades can refresh native observations before data fences. */
export interface ManagerReviewPreparationGate {
  assertActorCurrent(): void;
  current(): Promise<void>;
}

function constraints(format: string): ManagerReviewInspectedOutput["limitations"] {
  if (["xlsx", "xls", "xlsm", "xlsb", "numbers", "ods", "csv", "tsv"].includes(format))
    return ["stored-values-no-recalculation"];
  if (["doc", "docx", "odt", "rtf", "ppt", "pptx", "odp"].includes(format))
    return ["stored-text-no-layout-or-media"];
  if (format === "pdf") return ["stored-pdf-text-no-ocr-or-layout"];
  if (["pages", "key", "keynote"].includes(format)) return ["saved-apple-preview-only"];
  return [];
}

function boundContent(
  extracted: Awaited<ReturnType<typeof decodeManagerContent>>,
  budget: { passages: number; characters: number },
) {
  let limited = extracted.limited;
  const passages = [];
  for (const passage of extracted.passages) {
    if (budget.passages <= 0 || budget.characters <= 0) {
      limited = true;
      break;
    }
    const text = passage.text.slice(0, budget.characters);
    limited ||= text.length !== passage.text.length;
    passages.push({ locator: passage.locator, text });
    budget.passages--;
    budget.characters -= text.length;
  }
  const limitations = constraints(extracted.format);
  if (limited) limitations.push("bounded-context");
  if (!passages.length) {
    limited = true;
    limitations.push("no-extractable-text");
  }
  return { format: extracted.format, passages, limited, limitations };
}

/** Reads actual authorized output bytes. The receipt contains bounded decoded content, never bytes. */
export async function prepareManagerReview(
  ports: ManagerReviewPorts,
  task: ManagerTask,
  attemptId: string,
  authority: ManagerReviewAuthority,
  signal?: AbortSignal,
  executionContext?: ManagerReviewExecutionContext,
  executionGate?: ManagerReviewPreparationGate,
): Promise<{
  request: ReturnType<typeof createManagerReviewRequest>;
  objective: string;
  inspectionReceipt: ManagerReviewInspectionReceipt;
}> {
  if (executionGate) executionGate.assertActorCurrent();
  else authority.assertCurrent();
  task = ManagerTaskSchema.parse(task);
  if (
    !task.approved ||
    task.approved.proposalRevision !== task.proposal.revision ||
    task.approved.proposalDigest !== task.proposal.digest ||
    ["cancelled", "failed", "awaiting_approval", "proposed"].includes(task.state)
  )
    throw new ManagerReviewError();
  const input = { task, authority, signal };
  const current = executionGate?.current ?? managerReviewCurrent(authority, signal);
  await current();
  if (
    typeof ports.assertInspectionCurrent !== "function" ||
    !(await checkManagerReviewSources(ports, input, current))
  )
    throw new ManagerReviewError();
  const files = await readManagerReviewOutputs(ports, input, current);
  if (!files) throw new ManagerReviewError();
  const decoderSignal = AbortSignal.any(
    [signal, authority.signal].filter((item): item is AbortSignal => !!item),
  );
  const outputs: ManagerReviewInspectedOutput[] = [];
  const budget = { passages: 30, characters: 24_000 };
  for (const file of files) {
    const extracted = await decodeManagerContent(file.bytes, file.deliverable.path, decoderSignal);
    await current();
    outputs.push(
      sealManagerReviewOutput({
        deliverable: file.deliverable,
        ...boundContent(extracted, budget),
      }),
    );
  }
  // The bytes can change during decoding; check actual file/source snapshots again before delivery.
  if (
    !(await readManagerReviewOutputs(ports, input, current)) ||
    !(await checkManagerReviewSources(ports, input, current))
  )
    throw new ManagerReviewError();
  const inspectionReceipt = sealManagerReviewInspection({
    version: 1,
    taskId: task.id,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
    resultRevision: task.resultRevision,
    attemptId,
    coverage: "stored-content",
    outputs,
    sourceDigests: task.proposal.sourceEvidence.map(managerSourceEvidenceDigest),
    sourceLimited: task.proposal.sourceEvidence.some((source) => source.limited),
  });
  const request = executionContext
    ? createManagerExecutionReviewRequest(task, attemptId, inspectionReceipt, executionContext)
    : createManagerReviewRequest(task, attemptId, inspectionReceipt);
  const objective = executionContext
    ? createManagerExecutionReviewPrompt(task, attemptId, inspectionReceipt, executionContext)
    : createManagerReviewPrompt(task, attemptId, inspectionReceipt);
  await current();
  ports.assertInspectionCurrent(task, inspectionReceipt, authority);
  authority.assertCurrent();
  return { request, objective, inspectionReceipt };
}
