import {
  createManagerPeerEvidencePacketSchema,
  createManagerPeerReviewDispatchSchema,
} from "@getpaseo/protocol/manager-peer-evidence";
import { ManagerExecutionWitnessSchema } from "../manager/native-evidence/index.js";
import { ManagerReviewInspectionReceiptSchema } from "../manager-review/index.js";
import type { z } from "zod";

/** Host-private validation: exactly the actual canonical witness and bounded content owner schemas. */
export const ManagerPeerEvidencePacketSchema = createManagerPeerEvidencePacketSchema({
  inspection: ManagerReviewInspectionReceiptSchema,
  witness: ManagerExecutionWitnessSchema,
});
export type ManagerPeerEvidencePacket = z.infer<typeof ManagerPeerEvidencePacketSchema>;
export type ManagerPeerProducerPacket = Extract<ManagerPeerEvidencePacket, { kind: "producers" }>;
export type ManagerPeerReviewPacket = Extract<ManagerPeerEvidencePacket, { kind: "review" }>;
export const ManagerPeerReviewDispatchSchema = createManagerPeerReviewDispatchSchema({
  inspection: ManagerReviewInspectionReceiptSchema,
  witness: ManagerExecutionWitnessSchema,
});
export type ManagerPeerReviewDispatch = z.infer<typeof ManagerPeerReviewDispatchSchema>;
