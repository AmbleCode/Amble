import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { z } from "zod";
import type {
  ManagerProposal,
  ManagerTask,
  ManagerSourceEvidence,
  ManagerProjectContext,
} from "@getpaseo/protocol/manager";
import type {
  ManagerPeerBinding,
  ManagerPeerChallenge,
  ManagerPeerPayload,
} from "@getpaseo/protocol/manager-peer";
import { ManagerPeerPayloadSchema } from "@getpaseo/protocol/manager-peer";
import {
  ManagerRemoteSnapshotSchema,
  managerProducerQueueTaskId,
  type ManagerAuthority,
  type ManagerRemoteInput,
  type ManagerCurrentRemoteSnapshot,
  type ManagerAdaptationAdmission,
  type ManagerExecutionPlan,
} from "../manager/index.js";
import {
  ManagerPeerError,
  managerPeerDigest,
  managerPeerPayloadDigest,
} from "../manager-peer/index.js";
import { createManagerPeerOutputReader } from "../manager-peer-content/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import {
  createManagerPeerEvidenceVerifier,
  ManagerPeerEvidencePacketSchema,
  sealManagerPeerReviewDispatch,
  type ManagerPeerReviewDispatch,
  type ManagerPeerEvidencePacket,
} from "../manager-peer-evidence/index.js";
import type { LocalManagerPorts, createLocalManagerHost } from "../manager-host/index.js";
import type { createManagerPeerHost } from "./management.js";
import { createManagerPeerConnections } from "./connections.js";
import {
  captureManagerSourceAdaptationObservation,
  captureManagerCurrentSourceExecution,
  refreshManagerCurrentExecutionContent,
} from "./source-observations.js";
import type { ManagerPeerLink } from "./links-store.js";
import {
  managerPeerExecutionRef,
  ManagerPeerExecutionEvidenceSchema,
  type ManagerPeerExecutionControlPacket,
} from "../manager-peer-execution/index.js";
import { createManagerSourceExecution } from "./source-execution.js";
import {
  assertManagerPeerSourceCapture,
  assertManagerPeerOutputAllocation,
  assertManagerPeerOutputCapture,
  assertManagerPeerOutputMetadata,
  managerPeerOutputCacheKey,
  managerPeerHasObservedAssociation,
  type ManagerPeerSourceCapture,
  type ManagerPeerOutputCapture,
} from "./source-cache.js";

type Host = ReturnType<typeof createLocalManagerHost>;
type Peer = ReturnType<typeof createManagerPeerHost>;
type ReviewInput = ManagerRemoteInput & {
  attemptId: string;
  inspectionReceipt: ManagerPeerReviewDispatch["inspection"];
  objective: string;
};
const NativeReply = z
  .object({
    snapshot: ManagerRemoteSnapshotSchema,
    observedAt: z.number().finite(),
    evidence: z
      .union([ManagerPeerEvidencePacketSchema, ManagerPeerExecutionEvidenceSchema])
      .optional(),
  })
  .strict();

/** A remote capture answers for five seconds unless a finished terminal only needs its identity. */
export const MANAGER_PEER_CAPTURE_WINDOW_MS = 5_000;

/**
 * The freshness guard for a native observation. `full` is the ordinary guard for running
 * state. `identity` keeps the same binding/lease/epoch check but not the age, so a caller
 * that is reading a terminal which already finished can accept an older observation; a
 * finished turn cannot change. Identity failures are never relaxed.
 */
export function createManagerPeerObservationGuard(
  assertCurrent: () => void,
  observedAt: number,
  now: () => number = Date.now,
): { full: (() => void) & { assertAge(): void }; identity: () => void } {
  const assertAge = () => {
    const at = now();
    if (at < observedAt || at >= observedAt + MANAGER_PEER_CAPTURE_WINDOW_MS)
      throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
  };
  const identity = () => {
    assertCurrent();
  };
  const full = Object.assign(
    () => {
      identity();
      assertAge();
    },
    { assertAge },
  );
  return { full, identity };
}

/** Source owns no foreign queue. Native peer receipts and actual output bytes compose the existing controller. */
export function createManagerPeerSource(ports: {
  hostId: string;
  host(): Host;
  peer(): Peer;
  sourceAuthority(binding: ManagerPeerBinding): Promise<ManagerAuthority>;
}) {
  const listeners = new Set<(event: { taskId: string; proposalRevision: number }) => void>();
  const snapshots = new Map<
    string,
    { value: z.infer<typeof NativeReply>; assertCurrent(): void }
  >();
  const bytes = new Map<string, ManagerPeerOutputCapture>();
  const sourceEvidence = new Map<string, ManagerPeerSourceCapture>();
  const reviews = new Map<
    string,
    { packet: Extract<ManagerPeerEvidencePacket, { kind: "review" }>; assertCurrent(): void }
  >();
  const prepared = new Map<
    string,
    {
      packet: ManagerPeerReviewDispatch;
      input: ManagerRemoteInput;
      operation: "acceptReview" | "resumeReview";
      assertCurrent(): void;
    }
  >();
  const operations = new Map<
    string,
    { input: ManagerRemoteInput; payload: ManagerPeerPayload; assertCurrent(): void }
  >();
  const boundTasks = new WeakMap<ManagerAuthority, ManagerTask>();
  const nativeObservations = new WeakMap<() => void, () => void>();
  let closed = false;
  const dataGuard = (
    assertCurrent: () => void,
    observedAt: number,
    assertObservationCurrent?: () => void,
  ) => {
    const guard = createManagerPeerObservationGuard(assertCurrent, observedAt);
    const { full } = guard;
    if (assertObservationCurrent)
      nativeObservations.set(full, () => {
        assertObservationCurrent();
        full.assertAge();
      });
    return guard;
  };
  function current(binding: ManagerPeerBinding) {
    if (closed) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    ports.peer().sourceTask(binding);
    const link = ports.peer().links.get(binding.grantId);
    if (
      !link ||
      link.state !== "active" ||
      managerPeerDigest(link.binding) !== managerPeerDigest(binding)
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  }
  const emit = (binding: ManagerPeerBinding) => {
    for (const listener of listeners)
      listener({ taskId: binding.sourceTaskId, proposalRevision: binding.proposalRevision });
  };
  const connections = createManagerPeerConnections({
    links: ports.peer().links,
    prove: (challenge) => ports.peer().proof.prove(challenge),
    assertTaskCurrent: current,
    async currentExecution(binding) {
      const authority = await ports.sourceAuthority(binding);
      current(binding);
      const observed = ports.host().service.getEffectiveExecution(binding.sourceTaskId, authority);
      observed.assertCurrent();
      return { execution: observed.execution, assertCurrent: observed.assertCurrent };
    },
    changed: emit,
  });
  const off = ports.peer().links.subscribe((taskId) => {
    if (taskId) {
      for (const link of ports
        .peer()
        .links.list()
        .filter((l) => l.binding.sourceTaskId === taskId))
        emit(link.binding);
    }
  });
  const linkFor = (
    input: Pick<ManagerRemoteInput, "task" | "hostId" | "projectId" | "workspaceId">,
  ) => {
    const link = ports
      .peer()
      .links.find(
        input.task.id,
        input.task.proposal.digest,
        input.hostId,
        input.projectId,
        input.workspaceId,
      );
    if (!link) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    current(link.binding);
    return link;
  };
  const assertOutputCurrent = (task: ManagerTask, output: ManagerTask["deliverables"][number]) => {
    const link = linkFor({ task, ...output });
    const captured = snapshots.get(link.binding.grantId);
    assertManagerPeerOutputMetadata(
      task,
      output,
      captured && {
        binding: captured.value.snapshot.binding,
        deliverables: captured.value.snapshot.deliverables,
        assertCurrent: captured.assertCurrent,
      },
    );
  };
  function nativeDependency(
    task: ManagerTask,
    dependency: ManagerRemoteInput["dependencies"][number],
    authority: ManagerAuthority,
  ) {
    authority.assertCurrent();
    const step = task.proposal.steps.find((s) => s.id === dependency.stepId);
    if (
      !step ||
      dependency.inspection.availability !== "available" ||
      !dependency.inspection.conversation ||
      managerPeerDigest(dependency.inspection.conversation) !==
        managerPeerDigest(dependency.witness.conversation)
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (step.hostId === ports.hostId) {
      const generation = task.executionGeneration ?? 0;
      const queueId = managerProducerQueueTaskId(
        task.id,
        task.proposal.revision,
        step.id,
        generation,
      );
      const actual = ports
        .host()
        .store.execution.getExecutionWitness(
          queueId,
          dependency.witness.messageId,
          authority.principalKey,
        );
      if (!actual || managerPeerDigest(actual) !== managerPeerDigest(dependency.witness))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    } else {
      const link = linkFor({
        task,
        hostId: step.hostId,
        projectId: step.projectId,
        workspaceId: step.workspaceId,
      });
      const snapshot = snapshots.get(link.binding.grantId);
      snapshot?.assertCurrent();
      const actual = snapshot?.value.snapshot.steps.find((s) => s.stepId === step.id);
      if (
        !actual?.witness ||
        managerPeerDigest(actual.witness) !== managerPeerDigest(dependency.witness) ||
        managerPeerDigest(actual.inspection) !== managerPeerDigest(dependency.inspection)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
  }
  async function request(
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
    input?: ManagerRemoteInput,
    assertOperationCurrent?: () => void,
    packet?: ManagerPeerExecutionControlPacket,
  ) {
    if (input?.execution && input.execution.generation > 0 && !payload.execution)
      payload = ManagerPeerPayloadSchema.parse({ ...payload, execution: input.execution });
    if (input)
      operations.set(managerPeerDigest([link.binding.grantId, requestId]), {
        input,
        payload,
        assertCurrent() {
          current(link.binding);
          assertOperationCurrent?.();
        },
      });
    const started = Date.now();
    const response = await transportRequest(link, requestId, payload, packet);
    response.assertCurrent();
    if (response.result.state === "uncertain") return undefined;
    if ("packet" in response && response.packet !== undefined) {
      const native = NativeReply.parse(response.packet);
      if (managerPeerDigest(native.snapshot.binding) !== managerPeerDigest(link.binding))
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      // Convert target remaining time conservatively; clock skew does not extend approval.
      const remaining =
        native.snapshot.runningDeadline === undefined
          ? undefined
          : Math.max(0, native.snapshot.runningDeadline - native.observedAt);
      const normalized = {
        ...native,
        snapshot: {
          ...native.snapshot,
          ...(remaining === undefined ? {} : { runningDeadline: started + remaining }),
        },
      };
      const guard = dataGuard(response.assertCurrent, started, response.assertObservationCurrent);
      snapshots.set(link.binding.grantId, {
        value: normalized,
        assertCurrent: guard.full,
      });
      return { ...response, assertCurrent: guard.full, assertTerminalCurrent: guard.identity };
    }
    return { ...response, assertTerminalCurrent: response.assertCurrent };
  }
  function transportRequest(
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
    packet?: ManagerPeerExecutionControlPacket,
  ) {
    if (!packet) return connections.request(link, requestId, payload);
    if (payload.operation === "acceptReview" || payload.operation === "resumeReview")
      return connections.review(link, requestId, payload, packet);
    return connections.execution(link, requestId, payload, packet);
  }
  async function status(
    link: ManagerPeerLink,
    requestId: string,
  ): Promise<ManagerCurrentRemoteSnapshot> {
    const response = await request(link, requestId, { operation: "status" });
    const native = snapshots.get(link.binding.grantId);
    if (!response || !native || response.result.evidence?.kind !== "status")
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    response.assertCurrent();
    const snapshot = native.value.snapshot;
    const digest = managerPeerDigest(snapshot);
    return {
      snapshot,
      assertCurrent: response.assertCurrent,
      assertTerminalCurrent: response.assertTerminalCurrent ?? response.assertCurrent,
      captureAdaptation(input, authority, admission) {
        if (
          snapshot.binding.sourceTaskId !== input.task.id ||
          snapshot.binding.proposalDigest !== input.task.proposal.digest ||
          snapshot.binding.proposalRevision !== input.task.proposal.revision
        )
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        const originalNative = nativeObservations.get(response.assertCurrent);
        if (!originalNative) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        return captureManagerSourceAdaptationObservation(
          ports.host(),
          input,
          authority,
          admission,
          {
            assertCurrent: response.assertCurrent,
            assertObservationCurrent() {
              originalNative();
              if (managerPeerDigest(snapshot) !== digest)
                throw new ManagerPeerError("MANAGER_PEER_REVOKED");
            },
          },
        );
      },
    };
  }
  const outputReader = createManagerPeerOutputReader({
    request: async (binding, requestId, payload) => {
      const link = ports.peer().links.get(binding.grantId);
      if (!link) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const response = await connections.request(link, requestId, payload);
      // Output bytes are finished content bound by the deliverable's recorded revision and
      // digest, which the reader and every later use recheck against fresh metadata. The
      // capture age belongs to running state, so it does not apply; link and task currency do.
      return {
        result: response.result,
        assertCurrent: response.assertCurrent,
        assertObservationCurrent: response.assertObservationCurrent,
      };
    },
    assertBindingCurrent: (binding) => {
      current(binding);
      connections.assertCurrent(binding);
    },
    captureObservation: (snapshot, assertObservationCurrent) => {
      nativeObservations.set(snapshot.assertCurrent, assertObservationCurrent);
    },
  });
  const verifier = createManagerPeerEvidenceVerifier({
    readCurrent: async (binding, _association, authority) => {
      const captured = reviews.get(binding.grantId);
      if (!captured) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const link = ports.peer().links.get(binding.grantId)!;
      const response = await request(link, `review-read:${randomUUID()}`, {
        operation: "reviewEvidence",
        attemptId: captured.packet.inspection.attemptId,
        resultRevision: captured.packet.reviewedTask.resultRevision,
        deliverableIds: captured.packet.reviewedTask.deliverables.map((o) => o.id).slice(0, 12),
      });
      authority.assertCurrent();
      if (!response) return undefined;
      const packet = snapshots.get(binding.grantId)?.value.evidence;
      if (packet?.kind !== "review") return undefined;
      reviews.set(binding.grantId, { packet, assertCurrent: response.assertCurrent });
      return packet;
    },
    assertEvidenceCurrent: (packet) => {
      const read = reviews.get(packet.binding.grantId);
      if (!read || managerPeerDigest(read.packet) !== managerPeerDigest(packet))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      read.assertCurrent();
    },
  });
  async function readSelectedSources(
    manager: Parameters<NonNullable<LocalManagerPorts["peers"]>["sources"]>[0],
    sourceIds: string[],
    authority: ManagerAuthority,
    proposal?: ManagerProposal,
  ) {
    const selected = (
      proposal?.sources ??
      ports
        .peer()
        .links.catalogues()
        .flatMap((c) => c.catalogue.projects)
        .flatMap((p) => p.sources)
    ).filter((s) => s.hostId !== ports.hostId && sourceIds.includes(s.id));
    const result: ManagerSourceEvidence[] = [];
    for (const source of selected) {
      const link = ports
        .peer()
        .links.list()
        .find(
          (l) =>
            l.state === "active" &&
            l.binding.sourceManagerId === manager.id &&
            l.binding.targetHostId === source.hostId &&
            l.binding.targetProjectId === source.projectId &&
            l.binding.targetWorkspaceId === source.workspaceId &&
            (!proposal || l.binding.proposalDigest === proposal.digest),
        );
      if (!link) {
        const evidence = await ports.peer().readKnowledge(manager, [source], authority);
        result.push(...evidence);
        continue;
      }
      const response = await connections.request(link, `knowledge:${randomUUID()}`, {
        operation: "selectedKnowledge",
        sourceIds: [source.id],
      });
      if (
        response.result.evidence?.kind !== "knowledge" ||
        response.result.evidence.sources.length !== 1
      )
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const evidence = response.result.evidence.sources[0]!;
      response.assertCurrent();
      nativeObservations.set(response.assertCurrent, response.assertObservationCurrent);
      sourceEvidence.set(source.id, {
        evidence,
        sourceDigest: managerPeerDigest(source),
        assertCurrent: response.assertCurrent,
      });
      result.push(evidence);
    }
    authority.assertCurrent();
    return result;
  }
  async function readOutput(
    ref: Parameters<NonNullable<LocalManagerPorts["peers"]>["readFile"]>[0],
    authority: ManagerAuthority,
    maxBytes: number,
    task = boundTasks.get(authority),
  ) {
    authority.assertScope({ kind: "host" });
    assertManagerPeerOutputAllocation(task, ref);
    const link = linkFor({ task, ...ref });
    const value = await status(link, `outputs:${randomUUID()}`);
    const output = value.snapshot.deliverables.find(
      (d) =>
        d.path === ref.path &&
        d.hostId === ref.hostId &&
        d.projectId === ref.projectId &&
        d.workspaceId === ref.workspaceId,
    );
    if (!output || output.sizeBytes > maxBytes)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    // A producer output captured earlier is immutable at the revision the finished turn produced.
    // Verify the current metadata against that snapshot and reuse its bytes instead of reading
    // them again through an observation whose freshness window may have passed.
    const captured = bytes.get(managerPeerOutputCacheKey(task, ref));
    if (
      captured &&
      captured.revision === output.revision &&
      createHash("sha256").update(captured.bytes).digest("hex") === output.digest &&
      managerPeerDigest(captured.binding) === managerPeerDigest(link.binding)
    )
      return captured;
    const actual = await outputReader.read(link.binding, output, {
      requestId: `bytes:${randomUUID()}`,
      signal: authority.signal,
    });
    authority.assertCurrent();
    actual.assertCurrent();
    current(link.binding);
    bytes.set(managerPeerOutputCacheKey(task, ref), { ...actual, binding: link.binding });
    return actual;
  }
  function assertReviewPacketMatch(
    packet: ManagerPeerReviewDispatch,
    input: ReviewInput,
    binding: ManagerPeerBinding,
    association: ManagerCurrentRemoteSnapshot["snapshot"]["association"],
  ) {
    if (
      managerPeerDigest(packet.binding) !== managerPeerDigest(binding) ||
      managerPeerDigest(packet.association) !== managerPeerDigest(association) ||
      packet.sourceTask.id !== input.task.id ||
      packet.sourceTask.proposal.digest !== input.task.proposal.digest ||
      packet.sourceTask.resultRevision !== input.task.resultRevision ||
      packet.attemptId !== input.attemptId ||
      packet.objective !== input.objective ||
      managerPeerDigest(packet.inspection) !== managerPeerDigest(input.inspectionReceipt) ||
      managerPeerDigest([
        packet.producerStepIds,
        packet.producerPlacements,
        packet.producerWitnesses,
      ]) !==
        managerPeerDigest([
          input.dependencies.map((entry) => entry.stepId),
          input.dependencies.map((entry) => entry.inspection.placement),
          input.dependencies.map((entry) => entry.witness),
        ])
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  }
  async function sendReview(
    input: ReviewInput,
    authority: ManagerAuthority,
    operation: "acceptReview" | "resumeReview",
  ) {
    const link = linkFor(input);
    const existing = await status(link, `associate:${input.requestId}`);
    existing.assertCurrent();
    if (
      operation === "resumeReview" &&
      existing.snapshot.resumableReviewAttemptId !== input.attemptId
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (input.dependencies.length !== input.task.proposal.steps.length)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    for (const dependency of input.dependencies)
      nativeDependency(input.task, dependency, authority);
    const localSources = input.task.proposal.sources.filter(
      (source) => source.hostId === ports.hostId,
    );
    if (localSources.length) {
      const actual = await ports.host().nativeSelectedKnowledge(
        localSources.map((source) => source.id),
        authority,
      );
      for (const source of localSources) {
        const approved = input.task.proposal.sourceEvidence.find(
          (evidence) => evidence.sourceId === source.id,
        );
        const found = actual.find((evidence) => evidence.sourceId === source.id);
        if (
          !approved ||
          !found ||
          managerSourceEvidenceDigest(approved) !== managerSourceEvidenceDigest(found)
        )
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      }
    }
    await readSelectedSources(
      input.manager,
      input.task.proposal.sources
        .filter((source) => source.hostId !== ports.hostId)
        .map((source) => source.id),
      authority,
      input.task.proposal,
    );
    for (const output of input.task.deliverables.filter((item) => item.hostId !== ports.hostId)) {
      const fresh = await readOutput(output, authority, Math.max(output.sizeBytes, 1), input.task);
      if (
        fresh.revision !== output.revision ||
        createHash("sha256").update(fresh.bytes).digest("hex") !== output.digest
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
    const record = ports
      .host()
      .store.remote.list(input.task.id)
      .find(
        (entry) =>
          entry.role === "reviewer" &&
          entry.inspectionReceipt?.attemptId === input.attemptId &&
          entry.resultRevision === input.task.resultRevision,
      );
    if (!record) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const originalPacket = ports
      .host()
      .store.remote.readReviewDispatch(record.id, authority.principalKey);
    if (operation === "resumeReview" && !originalPacket)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const packet =
      originalPacket ??
      sealManagerPeerReviewDispatch({
        version: 1,
        kind: "review-dispatch",
        binding: link.binding,
        association: existing.snapshot.association,
        sourceTask: input.task,
        attemptId: input.attemptId,
        inspection: input.inspectionReceipt,
        objective: input.objective,
        producerStepIds: input.dependencies.map((d) => d.stepId),
        producerPlacements: input.dependencies.map((d) => d.inspection.placement),
        producerWitnesses: input.dependencies.map((d) => d.witness),
      });
    assertReviewPacketMatch(packet, input, link.binding, existing.snapshot.association);
    const assertCurrent = () => {
      authority.assertCurrent();
      current(link.binding);
      if (operation === "resumeReview") existing.assertCurrent();
      for (const dependency of input.dependencies)
        nativeDependency(input.task, dependency, authority);
      for (const source of input.task.proposal.sources) {
        const evidence = input.task.proposal.sourceEvidence.find(
          (item) => item.sourceId === source.id,
        );
        if (!evidence) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        if (source.hostId === ports.hostId)
          ports.host().assertNativeSourceCurrent(source, evidence, authority);
        else assertManagerPeerSourceCapture(source, evidence, sourceEvidence.get(source.id));
      }
      const stored = ports
        .host()
        .store.remote.list(input.task.id)
        .find(
          (r) =>
            r.role === "reviewer" &&
            r.inspectionReceipt?.attemptId === input.attemptId &&
            r.resultRevision === input.task.resultRevision,
        );
      if (
        !stored?.inspectionReceipt ||
        stored.inspectionReceipt.inspectionDigest !== packet.inspection.inspectionDigest ||
        stored.objective !== packet.objective
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      for (const output of input.task.deliverables) {
        if (output.hostId === ports.hostId)
          ports
            .host()
            .files.assertFile(
              output,
              authority,
              output.revision,
              output.digest,
              Math.max(output.sizeBytes, 1),
            );
        else {
          const outputLink = linkFor({ task: input.task, ...output });
          const read = assertManagerPeerOutputCapture(
            bytes.get(managerPeerOutputCacheKey(input.task, output)),
            outputLink.binding,
            Math.max(output.sizeBytes, 1),
          );
          if (
            !read ||
            read.revision !== output.revision ||
            createHash("sha256").update(read.bytes).digest("hex") !== output.digest
          )
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          read.assertCurrent();
        }
      }
    };
    assertCurrent();
    ports.host().store.remote.prepareReviewDispatch(record.id, packet, authority.principalKey);
    assertCurrent();
    prepared.set(managerPeerDigest([link.binding.grantId, input.requestId]), {
      packet,
      input,
      operation,
      assertCurrent,
    });
    const response = await connections.review(
      link,
      input.requestId,
      {
        operation,
        attemptId: input.attemptId,
        resultRevision: input.task.resultRevision,
        packetDigest: packet.packetDigest,
      },
      packet,
    );
    response.assertCurrent();
    if (response.result.state !== "completed")
      throw new ManagerPeerError("MANAGER_PEER_EXECUTION_UNCERTAIN");
    return status(link, `status:${input.requestId}`);
  }
  const execution = createManagerSourceExecution({
    host: ports.host,
    link: linkFor,
    request,
    status,
    evidence(grantId) {
      const captured = snapshots.get(grantId);
      const packet = captured?.value.evidence;
      if (
        !captured ||
        !packet ||
        (packet.kind !== "execution-review" && packet.kind !== "execution-producers")
      )
        return undefined;
      return { packet, assertCurrent: captured.assertCurrent };
    },
  });
  const remote: NonNullable<
    NonNullable<LocalManagerPorts["peers"]>["runtime"]["execution"]["remote"]
  > = {
    ...execution.remote,
    async prepare(input, authority) {
      authority.assertCurrent();
      linkFor(input);
    },
    async start(input, authority) {
      const link = linkFor(input);
      authority.assertCurrent();
      for (const dependency of input.dependencies)
        nativeDependency(input.task, dependency, authority);
      const response = await request(
        link,
        input.requestId,
        { operation: "acceptSubgraph", stepIds: input.stepIds },
        input,
      );
      if (!response) throw new ManagerPeerError("MANAGER_PEER_EXECUTION_UNCERTAIN");
      return status(link, `status:${input.requestId}`);
    },
    async read(input, authority) {
      authority.assertCurrent();
      const link = linkFor(input);
      try {
        return await status(link, `inspect:${input.requestId}:${randomUUID()}`);
      } catch (error) {
        if (error instanceof ManagerPeerError && error.code === "MANAGER_PEER_UNAVAILABLE")
          return undefined;
        throw error;
      }
    },
    async cancel(input, authority) {
      authority.assertCurrent();
      const response = await request(
        linkFor(input),
        input.requestId,
        { operation: "cancel", reason: "Manager task cancelled" },
        input,
      );
      if (!response) throw new ManagerPeerError("MANAGER_PEER_EXECUTION_UNCERTAIN");
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startReview: (input, authority) => sendReview(input, authority, "acceptReview"),
    async resume(input, authority) {
      authority.assertCurrent();
      if (input.role === "reviewer") return sendReview(input, authority, "resumeReview");
      const link = linkFor(input);
      const existing = await status(link, `resume-check:${input.requestId}`);
      existing.assertCurrent();
      if (
        !input.stepIds.length ||
        input.stepIds.some((id) => !existing.snapshot.resumableStepIds?.includes(id))
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      for (const dependency of input.dependencies)
        nativeDependency(input.task, dependency, authority);
      const response = await request(
        link,
        input.requestId,
        { operation: "resumeSubgraph", stepIds: input.stepIds },
        input,
        existing.assertCurrent,
      );
      if (!response) throw new ManagerPeerError("MANAGER_PEER_EXECUTION_UNCERTAIN");
      return status(link, `status:${input.requestId}`);
    },
    async qualifyReview(input, snapshot, authority) {
      const link = linkFor(input);
      const stored = ports
        .host()
        .store.remote.list(input.task.id)
        .find((r) => r.role === "reviewer" && r.resultRevision === input.task.resultRevision);
      const attemptId = stored?.inspectionReceipt?.attemptId;
      if (!attemptId) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const response = await request(link, `review:${randomUUID()}`, {
        operation: "reviewEvidence",
        attemptId,
        resultRevision: input.task.resultRevision,
        deliverableIds: input.task.deliverables.map((o) => o.id).slice(0, 12),
      });
      response?.assertCurrent();
      const packet = snapshots.get(link.binding.grantId)?.value.evidence;
      if (
        !response ||
        packet?.kind !== "review" ||
        snapshot.association.coreTaskId !== packet.association.coreTaskId
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      reviews.set(link.binding.grantId, { packet, assertCurrent: response.assertCurrent });
      const qualified = await verifier.verifySourceReview(packet, input.task, authority);
      authority.assertCurrent();
      if (qualified.packet.kind !== "review")
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      return qualified.packet.review;
    },
  };
  // Polling reads only already-approved native graphs; peer events drive the existing controller.
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;
  const poll = async () => {
    if (closed || polling) return;
    polling = true;
    try {
      for (const link of ports
        .peer()
        .links.list()
        .filter((l) => l.state === "active")) {
        try {
          const stored = ports.peer().sourceTask(link.binding);
          if (["complete", "cancelled", "failed"].includes(stored.task.state)) continue;
          if (
            !stored.task.proposal.steps.some(
              (s) =>
                s.hostId === link.binding.targetHostId &&
                s.projectId === link.binding.targetProjectId &&
                s.workspaceId === link.binding.targetWorkspaceId,
            ) &&
            !(
              stored.task.proposal.reviewer.hostId === link.binding.targetHostId &&
              stored.task.proposal.reviewer.projectId === link.binding.targetProjectId &&
              stored.task.proposal.reviewer.workspaceId === link.binding.targetWorkspaceId
            )
          )
            continue;
          const records = ports
            .host()
            .store.remote.list(stored.task.id)
            .filter(
              (record) =>
                record.hostId === link.binding.targetHostId &&
                record.projectId === link.binding.targetProjectId &&
                record.workspaceId === link.binding.targetWorkspaceId &&
                record.phase !== "cancelled",
            );
          const observations = records.flatMap((record) =>
            [
              record.snapshot,
              record.executionDispatch,
              record.executionReviewDispatch,
              record.executionPlanDispatch,
              record.reviewDispatch,
            ].flatMap((value) => (value ? [value] : [])),
          );
          const associated = managerPeerHasObservedAssociation(link.binding, observations);
          // Unknown mutation acknowledgements remain reconciled by the existing controller.
          if (!associated && records.some((record) => record.phase === "uncertain"))
            emit(link.binding);
          // Enrollment without a native association cannot yet be polled for task status.
          if (!associated) continue;
          const previous = snapshots.get(link.binding.grantId)?.value.snapshot;
          const value = await status(link, `poll:${randomUUID()}`);
          if (managerPeerDigest(previous) !== managerPeerDigest(value.snapshot)) emit(link.binding);
        } catch {
          emit(link.binding);
        }
      }
    } finally {
      polling = false;
      if (!closed) {
        pollTimer = setTimeout(() => {
          void poll().catch(() => {});
        }, 1000);
        pollTimer.unref();
      }
    }
  };
  pollTimer = setTimeout(() => {
    void poll().catch(() => {});
  }, 1000);
  pollTimer.unref();
  function nativeProofOperation(
    challenge: ManagerPeerChallenge,
    authority: ManagerAuthority,
    operation: ReturnType<typeof operations.get>,
  ) {
    if (
      !operation?.payload.execution ||
      (!("packetDigest" in operation.payload) &&
        operation.payload.operation !== "associateExecution")
    )
      return undefined;
    if (
      !operation.input.recordId ||
      operation.payload.operation !== challenge.operation ||
      managerPeerPayloadDigest(operation.payload) !== challenge.payloadDigest
    )
      throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
    const native = ports.host().service.getExecutionOperationForProof(
      {
        recordId: operation.input.recordId,
        operation: challenge.operation,
        requestId: challenge.requestId,
        ...("packetDigest" in operation.payload
          ? { packetDigest: operation.payload.packetDigest }
          : {}),
      },
      authority,
    );
    native.assertCurrent();
    return native;
  }
  return {
    remote,
    connections,
    async assertSourceOperation(challenge: ManagerPeerChallenge) {
      const authority = await ports.sourceAuthority(challenge.binding);
      current(challenge.binding);
      const observed = ports
        .host()
        .service.getEffectiveExecution(challenge.binding.sourceTaskId, authority);
      if (
        !challenge.execution ||
        managerPeerDigest(challenge.execution) !== managerPeerDigest(observed.execution)
      )
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const key = managerPeerDigest([challenge.binding.grantId, challenge.requestId]);
      const operation = operations.get(key);
      const review = prepared.get(key);
      const native = nativeProofOperation(challenge, authority, operation);
      if (native) native.assertCurrent();
      else if (challenge.operation === "acceptReview" || challenge.operation === "resumeReview") {
        if (
          !review ||
          review.operation !== challenge.operation ||
          managerPeerPayloadDigest({
            operation: review.operation,
            attemptId: review.packet.attemptId,
            resultRevision: review.packet.sourceTask.resultRevision,
            packetDigest: review.packet.packetDigest,
          }) !== challenge.payloadDigest
        )
          throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
        review.assertCurrent();
      } else if (
        challenge.operation === "acceptSubgraph" ||
        challenge.operation === "resumeSubgraph" ||
        challenge.operation === "cancel"
      ) {
        if (
          !operation ||
          operation.payload.operation !== challenge.operation ||
          managerPeerPayloadDigest(operation.payload) !== challenge.payloadDigest
        )
          throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
        for (const dependency of operation.input.dependencies)
          nativeDependency(operation.input.task, dependency, authority);
      }
      const assertCurrent = () => {
        authority.assertCurrent();
        observed.assertCurrent();
        native?.assertCurrent();
        current(challenge.binding);
        review?.assertCurrent();
        operation?.assertCurrent();
        if (operation)
          for (const dependency of operation.input.dependencies)
            nativeDependency(operation.input.task, dependency, authority);
      };
      assertCurrent();
      return { assertCurrent };
    },
    async catalog(
      scope: Parameters<NonNullable<LocalManagerPorts["peers"]>["runtime"]["catalog"]>[0],
      authority: ManagerAuthority,
    ) {
      authority.assertScope(scope);
      if (scope.kind !== "host") return [];
      return ports
        .peer()
        .links.catalogues()
        .flatMap((c) => c.catalogue.projects);
    },
    async captureExecutionCurrent(
      task: ManagerTask,
      authority: ManagerAuthority,
      plan: ManagerExecutionPlan,
    ) {
      const assertMetadata = captureManagerCurrentSourceExecution(
        ports.host(),
        { task, plan },
        authority,
      );
      const effective = ports.host().service.getEffectiveExecution(task.id, authority);
      const guards: Array<() => void> = [];
      for (const project of task.proposal.projects.filter(
        (value) => value.hostId !== ports.hostId,
      )) {
        assertMetadata();
        const link = linkFor({ task, ...project });
        const catalogue = () =>
          ports
            .peer()
            .links.catalogues()
            .find((entry) => entry.catalogue.hostId === project.hostId);
        const selected = catalogue();
        if (!selected || selected.catalogue.publicPin !== link.binding.targetPin)
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const selectedDigest = managerPeerDigest(selected);
        const observed = await status(link, `current-execution:${randomUUID()}`);
        assertMetadata();
        observed.assertCurrent();
        if (
          managerPeerDigest(observed.snapshot.execution) !== managerPeerDigest(effective.execution)
        )
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        guards.push(() => {
          observed.assertCurrent();
          if (managerPeerDigest(catalogue()) !== selectedDigest)
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        });
      }
      await refreshManagerCurrentExecutionContent(task, authority, assertMetadata, {
        hostId: ports.hostId,
        readOutput,
        readSources: (ids) =>
          readSelectedSources(
            ports.host().store.requireManager(task.managerId, authority.principalKey).identity,
            ids,
            authority,
            task.proposal,
          ),
      });
      const assertCurrent = () => {
        assertMetadata();
        for (const guard of guards) guard();
        for (const output of task.deliverables.filter(
          (value) => value.hostId !== ports.hostId && value.availability === "available",
        ))
          assertOutputCurrent(task, output);
        for (const source of task.proposal.sources.filter(
          (value) => value.hostId !== ports.hostId,
        )) {
          const evidence = task.proposal.sourceEvidence.find(
            (value) => value.sourceId === source.id,
          );
          const captured = sourceEvidence.get(source.id);
          if (!evidence || !captured) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
          assertManagerPeerSourceCapture(source, evidence, captured);
        }
        assertMetadata();
      };
      assertCurrent();
      return { assertCurrent };
    },
    async captureAdaptation(
      task: ManagerTask,
      authority: ManagerAuthority,
      plan: import("../manager/execution-plan/index.js").ManagerExecutionPlan,
      admission?: ManagerAdaptationAdmission,
    ) {
      authority.assertScope({ kind: "host" });
      if (
        !admission ||
        ports.host().service.assertAdaptationMetadataCurrent(admission, task) !== "before"
      )
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const effective = ports.host().service.getEffectiveExecution(task.id, authority);
      const assertBefore = () => {
        authority.assertCurrent();
        effective.assertCurrent();
        if (ports.host().service.assertAdaptationMetadataCurrent(admission, task) !== "before")
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      };
      await refreshManagerCurrentExecutionContent(task, authority, assertBefore, {
        hostId: ports.hostId,
        readOutput,
        readSources: (ids) =>
          readSelectedSources(
            ports.host().store.requireManager(task.managerId, authority.principalKey).identity,
            ids,
            authority,
            task.proposal,
          ),
      });
      const guards: (() => void)[] = [];
      const applied: ((successor: ManagerTask) => void)[] = [];
      for (const project of task.proposal.projects.filter((p) => p.hostId !== ports.hostId)) {
        const link = linkFor({ task, ...project });
        const catalogue = () =>
          ports
            .peer()
            .links.catalogues()
            .find((entry) => entry.catalogue.hostId === project.hostId);
        const capturedCatalogue = catalogue();
        if (!capturedCatalogue || capturedCatalogue.catalogue.publicPin !== link.binding.targetPin)
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const catalogueDigest = managerPeerDigest(capturedCatalogue);
        const observed = await status(link, `adaptation-read:${randomUUID()}`);
        effective.assertCurrent();
        if (
          observed.snapshot.execution
            ? managerPeerDigest(observed.snapshot.execution) !==
              managerPeerDigest(effective.execution)
            : effective.execution.generation !== 0
        )
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        const paired = observed.captureAdaptation!({ task, plan }, authority, admission);
        guards.push(() => {
          current(link.binding);
          paired.assertCurrent();
          if (managerPeerDigest(catalogue()) !== catalogueDigest)
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        });
        applied.push((successor) => {
          paired.assertAppliedCurrent(successor);
          if (managerPeerDigest(catalogue()) !== catalogueDigest)
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        });
      }
      for (const output of task.deliverables.filter(
        (value) => value.hostId !== ports.hostId && value.availability === "available",
      )) {
        const link = linkFor({ task, ...output });
        const file = assertManagerPeerOutputCapture(
          bytes.get(managerPeerOutputCacheKey(task, output)),
          link.binding,
          Math.max(output.sizeBytes, 1),
        );
        const native = nativeObservations.get(file.assertCurrent);
        if (!native) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const paired = captureManagerSourceAdaptationObservation(
          ports.host(),
          { task, plan },
          authority,
          admission,
          { assertCurrent: file.assertCurrent, assertObservationCurrent: native },
        );
        const assertMetadata = () => {
          const value = snapshots.get(link.binding.grantId);
          const observed = value && nativeObservations.get(value.assertCurrent);
          if (!value || !observed) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
          assertManagerPeerOutputMetadata(task, output, {
            binding: value.value.snapshot.binding,
            deliverables: value.value.snapshot.deliverables,
            assertCurrent: observed,
          });
        };
        guards.push(() => paired.assertCurrent());
        applied.push((successor) => {
          paired.assertAppliedCurrent(successor);
          assertMetadata();
        });
      }
      for (const source of task.proposal.sources.filter((value) => value.hostId !== ports.hostId)) {
        const evidence = task.proposal.sourceEvidence.find((value) => value.sourceId === source.id);
        const captured = sourceEvidence.get(source.id);
        if (!evidence || !captured) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        assertManagerPeerSourceCapture(source, evidence, captured);
        const native = nativeObservations.get(captured.assertCurrent);
        if (!native) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const paired = captureManagerSourceAdaptationObservation(
          ports.host(),
          { task, plan },
          authority,
          admission,
          { assertCurrent: captured.assertCurrent, assertObservationCurrent: native },
        );
        guards.push(() => paired.assertCurrent());
        applied.push((successor) => {
          paired.assertAppliedCurrent(successor);
          assertManagerPeerSourceCapture(source, evidence, {
            ...captured,
            assertCurrent: native,
          });
          const latest = sourceEvidence.get(source.id);
          if (
            !latest ||
            latest.sourceDigest !== captured.sourceDigest ||
            managerSourceEvidenceDigest(latest.evidence) !== managerSourceEvidenceDigest(evidence)
          )
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        });
      }
      const assertObservationsCurrent = () => {
        authority.assertCurrent();
        for (const guard of guards) guard();
        for (const output of task.deliverables.filter(
          (value) => value.hostId !== ports.hostId && value.availability === "available",
        ))
          assertOutputCurrent(task, output);
      };
      const assertCurrent = () => {
        effective.assertCurrent();
        assertObservationsCurrent();
      };
      const expected = managerPeerExecutionRef({
        proposal: effective.approvedEnvelope,
        generation: plan.generation,
        plan,
      });
      const assertAppliedCurrent = () => {
        const actual = ports.host().service.getEffectiveExecution(task.id, authority);
        actual.assertCurrent();
        if (
          managerPeerDigest(actual.execution) !== managerPeerDigest(expected) ||
          managerPeerDigest(actual.approvedEnvelope) !==
            managerPeerDigest(effective.approvedEnvelope) ||
          !actual.plan ||
          managerPeerDigest(actual.plan) !== managerPeerDigest(plan)
        )
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        const successor = ports.host().store.getTask(task.id, authority.principalKey)?.task;
        if (!successor) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        for (const guard of applied) guard(successor);
        authority.assertCurrent();
      };
      assertCurrent();
      return { assertCurrent, assertAppliedCurrent };
    },
    async authorize(
      _manager: unknown,
      proposal: ManagerProposal,
      authority: ManagerAuthority,
      _purpose: string,
      task?: ManagerTask,
    ) {
      if (task) {
        const actual = ports.host().store.getTask(task.id, authority.principalKey);
        if (!actual || actual.task.proposal.digest !== proposal.digest)
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        boundTasks.set(authority, task);
      }
      if (!proposal.projects.some((p) => p.hostId !== ports.hostId)) {
        authority.assertCurrent();
        return;
      }
      authority.assertScope({ kind: "host" });
      for (const project of proposal.projects.filter((p) => p.hostId !== ports.hostId)) {
        const catalogue = ports
          .peer()
          .links.catalogues()
          .find((c) => c.catalogue.hostId === project.hostId);
        if (
          !catalogue?.catalogue.projects.some(
            (p) => p.projectId === project.projectId && p.workspaceId === project.workspaceId,
          )
        )
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        for (const allocation of [...proposal.steps, proposal.reviewer].filter(
          (a) =>
            a.hostId === project.hostId &&
            a.projectId === project.projectId &&
            a.workspaceId === project.workspaceId,
        ))
          if (
            !catalogue.catalogue.resources.some(
              (resource) => managerPeerDigest(resource) === managerPeerDigest(allocation.resource),
            )
          )
            throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      }
    },
    async inspect(placement: Parameters<Host["inspect"]>[0], authority: ManagerAuthority) {
      authority.assertScope({ kind: "host" });
      const candidates = ports
        .peer()
        .links.list()
        .filter((l) => l.state === "active" && l.binding.targetHostId === placement.hostId);
      for (const link of candidates) {
        const value = await status(link, `placement:${randomUUID()}`);
        const found = [
          ...value.snapshot.steps.flatMap((s) => (s.inspection ? [s.inspection] : [])),
          ...(value.snapshot.reviewer ? [value.snapshot.reviewer] : []),
        ].find((i) => i.placement.agentId === placement.agentId);
        if (found) {
          if (managerPeerDigest(found.placement) !== managerPeerDigest(placement))
            throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
          return found;
        }
      }
      return { placement, availability: "missing" as const };
    },
    sources: readSelectedSources,
    executionDependencies: execution.dependencies,
    assertSourceCurrent(
      source: Parameters<NonNullable<LocalManagerPorts["peers"]>["assertSourceCurrent"]>[0],
      evidence: ManagerSourceEvidence,
      authority: ManagerAuthority,
    ) {
      authority.assertCurrent();
      assertManagerPeerSourceCapture(source, evidence, sourceEvidence.get(source.id));
    },
    readFile: readOutput,
    snapshotFile(
      ref: Parameters<NonNullable<LocalManagerPorts["peers"]>["snapshotFile"]>[0],
      authority: ManagerAuthority,
      maxBytes: number,
    ) {
      authority.assertCurrent();
      const task = boundTasks.get(authority);
      assertManagerPeerOutputAllocation(task, ref);
      const link = linkFor({ task, ...ref });
      // A producer output captured for the finished turn is verified by its recorded digest and
      // revision at the inspection fence; reuse that snapshot instead of requiring a live
      // channel lease merely to read the same immutable bytes again.
      const captured = bytes.get(managerPeerOutputCacheKey(task, ref));
      if (captured) {
        if (managerPeerDigest(captured.binding) !== managerPeerDigest(link.binding))
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        return captured;
      }
      return assertManagerPeerOutputCapture(undefined, link.binding, maxBytes);
    },
    dependencies: async (
      input: { task: ManagerTask; dependencies: ManagerRemoteInput["dependencies"] },
      authority: ManagerAuthority,
    ) => {
      const assertCurrent = () => {
        authority.assertCurrent();
        for (const dependency of input.dependencies)
          nativeDependency(input.task, dependency, authority);
      };
      assertCurrent();
      return { assertCurrent };
    },
    async filterTaskForDelivery(task: ManagerTask, _manager: unknown, authority: ManagerAuthority) {
      authority.assertCurrent();
      const refreshed = new Set<string>();
      for (const output of task.deliverables.filter(
        (item) => item.hostId !== ports.hostId && item.availability === "available",
      )) {
        try {
          const link = linkFor({ task, ...output });
          if (refreshed.has(link.binding.grantId)) continue;
          try {
            const captured = snapshots.get(link.binding.grantId);
            if (!captured) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
            captured.assertCurrent();
          } catch {
            await status(link, `delivery:${randomUUID()}`);
          }
          refreshed.add(link.binding.grantId);
        } catch {
          authority.assertCurrent();
        }
      }
      const retained = {
        ...task,
        proposal: {
          ...task.proposal,
          sourceEvidence: task.proposal.sourceEvidence.map((e) => {
            if (e.hostId === ports.hostId) return e;
            const source = task.proposal.sources.find((s) => s.id === e.sourceId);
            try {
              if (!source) throw new Error();
              assertManagerPeerSourceCapture(source, e, sourceEvidence.get(source.id));
              return e;
            } catch {
              return { ...e, availability: "denied" as const, passages: [] };
            }
          }),
        },
      };
      retained.deliverables = task.deliverables.map((output) => {
        if (output.hostId === ports.hostId || output.availability !== "available") return output;
        try {
          assertOutputCurrent(task, output);
          return output;
        } catch {
          authority.assertCurrent();
          return { ...output, availability: "stale" as const };
        }
      });
      if (
        retained.review?.status === "passed" &&
        (retained.proposal.sourceEvidence.some((source) => source.availability !== "available") ||
          retained.deliverables.some((output) => output.availability !== "available"))
      )
        retained.review = {
          ...retained.review,
          status: "stale",
          summary: "Selected sources or output changed. Review again.",
        };
      return retained;
    },
    assertDeliveryCurrent(
      _manager: unknown,
      tasks: ManagerTask[],
      authority: ManagerAuthority,
      projects: ManagerProjectContext[],
    ) {
      authority.assertCurrent();
      for (const project of projects.filter((p) => p.hostId !== ports.hostId)) {
        const actual = ports
          .peer()
          .links.catalogues()
          .flatMap((c) => c.catalogue.projects)
          .find(
            (p) =>
              p.hostId === project.hostId &&
              p.projectId === project.projectId &&
              p.workspaceId === project.workspaceId,
          );
        if (!actual || managerPeerDigest(actual) !== managerPeerDigest(project))
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      }
      for (const task of tasks)
        for (const e of task.proposal.sourceEvidence.filter(
          (s) => s.hostId !== ports.hostId && s.passages.length,
        )) {
          const source = task.proposal.sources.find((s) => s.id === e.sourceId);
          if (!source) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          assertManagerPeerSourceCapture(source, e, sourceEvidence.get(source.id));
        }
      for (const task of tasks)
        for (const output of task.deliverables.filter(
          (item) => item.hostId !== ports.hostId && item.availability === "available",
        ))
          assertOutputCurrent(task, output);
    },
    assertRemoteReviewCurrent(
      task: ManagerTask,
      review: NonNullable<ManagerTask["review"]>,
      authority: ManagerAuthority,
    ) {
      authority.assertCurrent();
      if (execution.assertReviewCurrent(task, review, authority)) return;
      const captured = [...reviews.values()].find(
        (r) =>
          r.packet.review.attemptId === review.attemptId && r.packet.reviewedTask.id === task.id,
      );
      if (
        !captured ||
        captured.packet.reviewedTask.resultRevision !== task.resultRevision ||
        managerPeerDigest(captured.packet.review) !== managerPeerDigest(review)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      captured.assertCurrent();
    },
    async close() {
      closed = true;
      if (pollTimer) clearTimeout(pollTimer);
      off();
      connections.close();
      outputReader.close();
      await outputReader.settled();
      listeners.clear();
    },
  };
}
