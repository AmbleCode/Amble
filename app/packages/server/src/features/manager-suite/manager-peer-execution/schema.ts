import type { z } from "zod";
import {
  createManagerPeerTerminalSchema,
  createManagerPeerExecutionDispatchSchema,
  createManagerPeerExecutionPlanSchema,
  createManagerPeerExecutionReviewDispatchSchema,
  createManagerPeerExecutionEvidenceSchema,
} from "@getpaseo/protocol/manager-peer-execution";
import { ManagerExecutionPlanSchema } from "../manager/execution-plan/index.js";
import {
  ManagerExecutionWitnessSchema,
  ManagerExecutionFailureReceiptSchema,
} from "../manager/native-evidence/index.js";
import { ManagerReviewInspectionReceiptSchema } from "../manager-review/index.js";

const owners = {
  plan: ManagerExecutionPlanSchema,
  witness: ManagerExecutionWitnessSchema,
  failure: ManagerExecutionFailureReceiptSchema,
  inspection: ManagerReviewInspectionReceiptSchema,
};

/** Native owner schemas only; this module never imports the orchestration core barrel. */
export const ManagerPeerTerminalSchema = createManagerPeerTerminalSchema(owners);
export type ManagerPeerTerminal = z.infer<typeof ManagerPeerTerminalSchema>;
export const ManagerPeerExecutionDispatchSchema = createManagerPeerExecutionDispatchSchema(owners);
export type ManagerPeerExecutionDispatch = z.infer<typeof ManagerPeerExecutionDispatchSchema>;
export const ManagerPeerExecutionPlanSchema = createManagerPeerExecutionPlanSchema(owners);
export type ManagerPeerExecutionPlanPacket = z.infer<typeof ManagerPeerExecutionPlanSchema>;
export const ManagerPeerExecutionReviewDispatchSchema =
  createManagerPeerExecutionReviewDispatchSchema(owners);
export type ManagerPeerExecutionReviewDispatch = z.infer<
  typeof ManagerPeerExecutionReviewDispatchSchema
>;
export const ManagerPeerExecutionEvidenceSchema = createManagerPeerExecutionEvidenceSchema(owners);
export type ManagerPeerExecutionEvidencePacket = z.infer<typeof ManagerPeerExecutionEvidenceSchema>;
export type ManagerPeerExecutionProducerPacket = Extract<
  ManagerPeerExecutionEvidencePacket,
  { kind: "execution-producers" }
>;
export type ManagerPeerExecutionReviewPacket = Extract<
  ManagerPeerExecutionEvidencePacket,
  { kind: "execution-review" }
>;
export type ManagerPeerExecutionPacket =
  | ManagerPeerExecutionDispatch
  | ManagerPeerExecutionPlanPacket
  | ManagerPeerExecutionReviewDispatch
  | ManagerPeerExecutionEvidencePacket;
