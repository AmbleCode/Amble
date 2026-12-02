import type { ManagerEffectiveExecution } from "./effective-execution.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import type { StoredManagerTask } from "./store.js";
import type { ManagerAuthority } from "./service.js";
import type { ManagerPeerTerminal } from "../manager-peer-execution/index.js";
import type {
  ManagerCurrentRemoteSnapshot,
  ManagerRemoteRecord,
  ManagerRemoteSnapshot,
} from "./remote-execution.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import type { ManagerScope } from "@getpaseo/protocol/manager";

/** Host-created native evidence capture; never a model/wire authority or an execution admission. */
export interface ManagerExecutionObservationCapture extends ManagerEffectiveExecution {
  readonly producerTerminals: readonly ManagerPeerTerminal[];
  assertCurrent(): void;
}

export interface ManagerExecutionObservationState {
  records: ManagerRemoteRecord[];
  producerTerminals: ManagerPeerTerminal[];
  localEvidence: unknown;
}

interface ObservationOwner {
  stored: StoredManagerTask;
  state: ManagerExecutionObservationState;
  scope: ManagerScope;
  assertStructuralCurrent(): void;
}

interface ObservationPorts {
  capture(stored: StoredManagerTask, authority: ManagerAuthority): ObservationOwner;
  read(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    terminals: readonly ManagerPeerTerminal[],
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot | undefined>;
  validate(
    snapshot: ManagerRemoteSnapshot,
    stored: StoredManagerTask,
    record: ManagerRemoteRecord,
  ): void;
  install(observations: ReadonlyMap<string, () => void>): void;
  currentTerminals(
    stored: StoredManagerTask,
    authority: ManagerAuthority,
    state: ManagerExecutionObservationState,
  ): ManagerPeerTerminal[];
}

function freezeEvidence(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const field of Object.values(value)) freezeEvidence(field);
  Object.freeze(value);
}

function snapshotEvidence(snapshot: ManagerRemoteSnapshot): unknown {
  // These existing progress/time counters are not native, source or file evidence.
  const { taskRevision: _revision, runningDeadline: _deadline, ...evidence } = snapshot;
  return evidence;
}

function stateDigest(state: ManagerExecutionObservationState): string {
  return managerDigest({
    ...state,
    records: state.records.map((record) => ({
      ...record,
      snapshot: record.snapshot ? snapshotEvidence(record.snapshot) : undefined,
    })),
  });
}

/** Actual status reads refresh observation guards only; all durable owners stay untouched. */
export class ManagerExecutionObservations {
  private readonly owners = new WeakMap<ManagerExecutionObservationCapture, ObservationOwner>();

  constructor(private readonly ports: ObservationPorts) {}

  async read(
    stored: StoredManagerTask,
    authority: ManagerAuthority,
    previous?: ManagerExecutionObservationCapture,
  ): Promise<ManagerExecutionObservationCapture> {
    const owner = previous ? this.owners.get(previous) : this.ports.capture(stored, authority);
    if (!owner) throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (
      managerDigest(stored) !== managerDigest(owner.stored) ||
      authority.principalKey !== owner.stored.principalKey ||
      managerDigest(authority.durablePrincipal) !== managerDigest(owner.stored.durablePrincipal)
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    const structural = () => {
      authority.signal?.throwIfAborted();
      authority.assertCurrent();
      authority.assertScope(owner.scope);
      owner.assertStructuralCurrent();
    };
    structural();
    await authority.recheck();
    structural();
    const staged = new Map<string, () => void>();
    for (const record of owner.state.records) {
      structural();
      const observed = await this.ports.read(
        record,
        owner.stored,
        owner.state.producerTerminals,
        authority,
      );
      structural();
      if (!observed || !record.snapshot) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      observed.assertCurrent();
      this.ports.validate(observed.snapshot, owner.stored, record);
      if (
        managerDigest(snapshotEvidence(observed.snapshot)) !==
        managerDigest(snapshotEvidence(record.snapshot))
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      staged.set(record.id, observed.assertCurrent);
    }
    structural();
    // One synchronous final boundary, before any ephemeral guard is installed.
    for (const assertCurrent of staged.values()) assertCurrent();
    structural();
    this.ports.install(staged);
    if (previous) {
      previous.assertCurrent();
      return previous;
    }
    const assertCurrent = () => {
      structural();
      if (
        managerDigest(this.ports.currentTerminals(owner.stored, authority, owner.state)) !==
        managerDigest(owner.state.producerTerminals)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
    };
    const value: ManagerExecutionObservationCapture = {
      ...managerEffectiveExecution(owner.stored),
      producerTerminals: owner.state.producerTerminals,
      assertCurrent,
    };
    freezeEvidence(value);
    this.owners.set(value, owner);
    assertCurrent();
    return value;
  }

  capture(
    stored: StoredManagerTask,
    state: ManagerExecutionObservationState,
    scope: ManagerScope,
    assertCurrent: () => ManagerExecutionObservationState,
  ): ObservationOwner {
    const snapshot = structuredClone({ stored, state, scope });
    freezeEvidence(snapshot);
    const digest = stateDigest(snapshot.state);
    return {
      ...snapshot,
      assertStructuralCurrent: () => {
        if (stateDigest(assertCurrent()) !== digest) throw new ManagerError("MANAGER_RESULT_STALE");
      },
    };
  }
}
