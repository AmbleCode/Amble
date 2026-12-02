import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "@getpaseo/protocol/manager-peer-evidence";
import { ManagerPeerError, managerPeerDigest } from "../manager-peer/index.js";
import {
  ManagerPeerExecutionDispatchSchema,
  ManagerPeerExecutionPlanSchema,
  ManagerPeerExecutionReviewDispatchSchema,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerExecutionPlanPacket,
  type ManagerPeerExecutionReviewDispatch,
} from "./schema.js";

export type ManagerPeerExecutionControlPacket =
  | ManagerPeerExecutionDispatch
  | ManagerPeerExecutionPlanPacket
  | ManagerPeerExecutionReviewDispatch;
export function parseManagerPeerExecutionControl(
  value: unknown,
): ManagerPeerExecutionControlPacket {
  try {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
      throw new Error();
    const kind = (value as { kind?: unknown })?.kind;
    if (kind === "execution-dispatch") return ManagerPeerExecutionDispatchSchema.parse(value);
    if (kind === "execution-plan") return ManagerPeerExecutionPlanSchema.parse(value);
    if (kind === "execution-review-dispatch")
      return ManagerPeerExecutionReviewDispatchSchema.parse(value);
    throw new Error();
  } catch {
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}

export function managerPeerExecutionPacketDigest(
  packet: ManagerPeerExecutionControlPacket,
): string {
  const { packetDigest: _digest, ...body } = parseManagerPeerExecutionControl(packet);
  return managerPeerDigest(body);
}
export function sealManagerPeerExecutionPacket(
  packet: Omit<ManagerPeerExecutionDispatch, "packetDigest">,
): ManagerPeerExecutionDispatch;
export function sealManagerPeerExecutionPacket(
  packet: Omit<ManagerPeerExecutionPlanPacket, "packetDigest">,
): ManagerPeerExecutionPlanPacket;
export function sealManagerPeerExecutionPacket(
  packet: Omit<ManagerPeerExecutionReviewDispatch, "packetDigest">,
): ManagerPeerExecutionReviewDispatch;
export function sealManagerPeerExecutionPacket<T extends ManagerPeerExecutionControlPacket>(
  packet: Omit<T, "packetDigest">,
): T;
export function sealManagerPeerExecutionPacket(
  packet: Omit<ManagerPeerExecutionControlPacket, "packetDigest">,
): ManagerPeerExecutionControlPacket {
  const candidate = {
    ...packet,
    packetDigest: "0".repeat(64),
  } as ManagerPeerExecutionControlPacket;
  candidate.packetDigest = managerPeerExecutionPacketDigest(candidate);
  return parseManagerPeerExecutionControl(candidate);
}
