import { createHash } from "node:crypto";
import { ManagerDeliverableSchema, type ManagerDeliverable } from "@getpaseo/protocol/manager";
import {
  MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
  type ManagerPeerBinding,
} from "@getpaseo/protocol/manager-peer";
import { ManagerPeerError } from "../manager-peer/index.js";
import { isAbortError } from "../abort-error.js";
import type { ManagerPeerContentAuthority, ManagerPeerFileSnapshot } from "./contracts.js";

export function unavailable(cause?: unknown): never {
  throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE", cause);
}
export function invalid(): never {
  throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
}
export function stale(): never {
  throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}
export function guard(operation: () => void): () => void {
  return () => {
    try {
      operation();
    } catch (error) {
      if (error instanceof ManagerPeerError) throw error;
      if (isAbortError(error)) throw error;
      unavailable(error);
    }
  };
}
export function byteDigest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
export function current(signal: AbortSignal, ...guards: ManagerPeerContentAuthority[]): void {
  if (signal.aborted) unavailable();
  for (const authority of guards) authority.assertCurrent();
  if (signal.aborted) unavailable();
}
export function selectedDeliverable(
  binding: ManagerPeerBinding,
  value: ManagerDeliverable,
): ManagerDeliverable {
  const result = ManagerDeliverableSchema.safeParse(value);
  if (!result.success) invalid();
  const deliverable = result.data;
  if (
    deliverable.hostId !== binding.targetHostId ||
    deliverable.projectId !== binding.targetProjectId ||
    deliverable.workspaceId !== binding.targetWorkspaceId
  )
    stale();
  if (
    deliverable.availability !== "available" ||
    deliverable.sizeBytes > MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES
  )
    unavailable();
  return Object.freeze(deliverable);
}
export function assertFile(deliverable: ManagerDeliverable, file: ManagerPeerFileSnapshot): void {
  if (
    !(file.bytes instanceof Uint8Array) ||
    file.bytes.length > MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES ||
    file.bytes.length !== deliverable.sizeBytes ||
    file.revision !== deliverable.revision ||
    byteDigest(file.bytes) !== deliverable.digest
  )
    stale();
}

/** Owns cancellation only. Files, sockets and their disposal remain with their injected owners. */
export class ContentLifetime {
  private closed = false;
  private readonly active = new Set<AbortController>();
  private readonly pending = new Set<Promise<unknown>>();
  close(): void {
    this.closed = true;
    for (const controller of this.active) controller.abort();
  }
  async settled(): Promise<void> {
    await Promise.allSettled(this.pending);
  }
  async run<T>(
    signals: Array<AbortSignal | undefined>,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.closed) unavailable();
    const controller = new AbortController();
    this.active.add(controller);
    const signal = AbortSignal.any([
      controller.signal,
      ...signals.filter((value): value is AbortSignal => !!value),
    ]);
    const promise = Promise.resolve().then(() => operation(signal));
    this.pending.add(promise);
    try {
      return await promise;
    } catch (error) {
      if (error instanceof ManagerPeerError) throw error;
      if (isAbortError(error)) throw error;
      unavailable(error);
    } finally {
      this.active.delete(controller);
      this.pending.delete(promise);
    }
  }
  assertOpen(): void {
    if (this.closed) unavailable();
  }
}
