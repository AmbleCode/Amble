import { createHash } from "node:crypto";
import { z } from "zod";
import { ManagerDeliverableSchema, type ManagerTask } from "@getpaseo/protocol/manager";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import { ManagerReviewError } from "./contracts.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const Limitation = z.enum([
  "stored-values-no-recalculation",
  "stored-text-no-layout-or-media",
  "stored-pdf-text-no-ocr-or-layout",
  "saved-apple-preview-only",
  "bounded-context",
  "no-extractable-text",
]);
const Output = z
  .object({
    deliverable: ManagerDeliverableSchema.strict(),
    format: z.string().min(1).max(16),
    passages: z
      .array(z.object({ locator: z.string().min(1).max(512), text: z.string().max(1200) }).strict())
      .max(30),
    limited: z.boolean(),
    limitations: z.array(Limitation).max(6),
    contentDigest: Digest,
  })
  .strict();

export function managerReviewDigest(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function contentKey(output: z.infer<typeof Output>): string {
  const { contentDigest: _digest, ...content } = Output.parse(output);
  return managerReviewDigest(JSON.stringify(content));
}

const Receipt = z
  .object({
    version: z.literal(1),
    taskId: Id,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    resultRevision: z.number().int().nonnegative(),
    attemptId: Id,
    coverage: z.literal("stored-content"),
    outputs: z.array(Output).min(1).max(100),
    sourceDigests: z.array(Digest).max(100),
    sourceLimited: z.boolean(),
    inspectionDigest: Digest,
  })
  .strict();

export function managerReviewInspectionDigest(receipt: z.infer<typeof Receipt>): string {
  const { inspectionDigest: _digest, ...content } = Receipt.parse(receipt);
  return managerReviewDigest(JSON.stringify(content));
}

/** Private host metadata, never an input accepted from a provider or the wire. */
export const ManagerReviewInspectionReceiptSchema = Receipt.superRefine((receipt, context) => {
  const passages = receipt.outputs.flatMap((output) => output.passages);
  if (
    passages.length > 30 ||
    passages.reduce((total, passage) => total + passage.text.length, 0) > 24_000 ||
    receipt.outputs.some((output) => contentKey(output) !== output.contentDigest) ||
    managerReviewInspectionDigest(receipt) !== receipt.inspectionDigest
  )
    context.addIssue({ code: "custom", message: "MANAGER_REVIEW_REQUIRED" });
});
export type ManagerReviewInspectionReceipt = z.infer<typeof ManagerReviewInspectionReceiptSchema>;
export type ManagerReviewInspectedOutput = z.infer<typeof Output>;

export function sealManagerReviewInspection(
  receipt: Omit<ManagerReviewInspectionReceipt, "inspectionDigest">,
): ManagerReviewInspectionReceipt {
  const candidate = { ...receipt, inspectionDigest: "0".repeat(64) };
  candidate.inspectionDigest = managerReviewInspectionDigest(candidate);
  return ManagerReviewInspectionReceiptSchema.parse(candidate);
}

export function sealManagerReviewOutput(
  output: Omit<ManagerReviewInspectedOutput, "contentDigest">,
): ManagerReviewInspectedOutput {
  const candidate = { ...output, contentDigest: "0".repeat(64) };
  candidate.contentDigest = contentKey(candidate);
  return Output.parse(candidate);
}

export function requireManagerReviewInspection(
  task: ManagerTask,
  attemptId: string,
  input: ManagerReviewInspectionReceipt,
): ManagerReviewInspectionReceipt {
  const receipt = ManagerReviewInspectionReceiptSchema.parse(input);
  if (
    receipt.taskId !== task.id ||
    receipt.proposalRevision !== task.proposal.revision ||
    receipt.proposalDigest !== task.proposal.digest ||
    receipt.resultRevision !== task.resultRevision ||
    receipt.attemptId !== attemptId ||
    JSON.stringify(receipt.outputs.map((output) => output.deliverable)) !==
      JSON.stringify(task.deliverables) ||
    JSON.stringify(receipt.sourceDigests) !==
      JSON.stringify(task.proposal.sourceEvidence.map(managerSourceEvidenceDigest)) ||
    receipt.sourceLimited !== task.proposal.sourceEvidence.some((source) => source.limited)
  )
    throw new ManagerReviewError();
  return receipt;
}
