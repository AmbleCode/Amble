import { randomUUID } from "node:crypto";
import type {
  ManagerIdentity,
  ManagerSourceEvidence,
  ManagerSelectedSource,
} from "@getpaseo/protocol/manager";
import {
  ManagerPeerManagementInputSchema,
  ManagerPeerManagementResultSchema,
  type ManagerPeerCatalogue,
} from "@getpaseo/protocol/manager-peer-management";
import type { ManagerPeerBinding, ManagerPeerEnrollment } from "@getpaseo/protocol/manager-peer";
import { ManagerPeerErrorCodeSchema } from "@getpaseo/protocol/manager-peer";
import {
  createManagerPeerProofPort,
  createManagerPeerService,
  ManagerPeerStore,
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  ManagerPeerError,
  type ManagerPeerPorts,
} from "../manager-peer/index.js";
import { captureManagerAuthority, type ManagerAuthorityPorts } from "../manager-host/index.js";
import type { ManagerAuthority, ManagerStore } from "../manager/index.js";
import { createManagerEnrollment, type ManagerEnrollmentPorts } from "./enrollment.js";
import { ManagerPeerLinksStore } from "./links-store.js";
import type { ManagerPeerManagementHost } from "./contracts.js";

export interface ManagerPeerHostPorts extends ManagerEnrollmentPorts {
  authority: ManagerAuthorityPorts;
  store: ManagerStore;
  grantPath: string;
  linkPath: string;
  catalogue(authority: ManagerAuthority): Promise<ManagerPeerCatalogue>;
  selectedKnowledge(
    sourceIds: string[],
    authority: ManagerAuthority,
  ): Promise<ManagerSourceEvidence[]>;
  target: Omit<
    ManagerPeerPorts<{
      proof: import("@getpaseo/protocol/manager-peer-management").ManagerEnrollmentProof;
      authority: ManagerAuthority;
    }>,
    "verifyEnrollment"
  >;
  assertSourceOperation(
    challenge: import("@getpaseo/protocol/manager-peer").ManagerPeerChallenge,
  ): Promise<{ assertCurrent(): void }>;
  changed(binding: ManagerPeerBinding): void;
}

/** Native enrollment administration and task proofs have disjoint entry points and purposes. */
export function createManagerPeerHost(ports: ManagerPeerHostPorts) {
  const enrollment = createManagerEnrollment(ports);
  const grants = new ManagerPeerStore(ports.grantPath);
  const links = new ManagerPeerLinksStore(ports.linkPath, ports.hostId, ports.publicPin);
  const selected = new Map<
    string,
    { source: ManagerSelectedSource; evidence: ManagerSourceEvidence; capturedAt: number }
  >();
  const pendingKnowledge = new Map<
    string,
    {
      targetHostId: string;
      sourceIds: string[];
      sources: ManagerSelectedSource[];
      assertCurrent(): void;
      resolve(value: ManagerSourceEvidence[]): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let closed = false;
  const current = () => {
    if (closed) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  };
  const sourceKey = (source: ManagerSelectedSource) => managerPeerDigest(source);
  const sourceTask = (binding: ManagerPeerBinding) => {
    current();
    const stored = ports.readSourceTask(binding.sourceTaskId);
    if (
      !stored ||
      stored.delegation ||
      !stored.approvedEnvelope ||
      !stored.task.approved ||
      !stored.durablePrincipal
    )
      throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
    const task = stored.task;
    const body: ManagerPeerEnrollment = {
      version: 1,
      sourceHostId: ports.hostId,
      sourcePin: ports.publicPin,
      targetHostId: binding.targetHostId,
      targetPin: binding.targetPin,
      targetProjectId: binding.targetProjectId,
      targetWorkspaceId: binding.targetWorkspaceId,
      task: {
        id: task.id,
        managerId: task.managerId,
        request: task.request,
        outcome: task.outcome,
        proposal: task.proposal,
        approved: task.approved!,
      },
    };
    if (
      binding.sourceHostId !== ports.hostId ||
      binding.sourcePin !== ports.publicPin ||
      binding.sourceManagerId !== task.managerId ||
      binding.proposalDigest !== task.proposal.digest ||
      binding.proposalRevision !== task.proposal.revision ||
      managerPeerEnvelopeDigest(body) !== binding.envelopeDigest ||
      managerPeerDigest(stored.approvedEnvelope) !== managerPeerDigest(task.proposal) ||
      task.state === "cancelled" ||
      task.state === "failed"
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    return stored;
  };
  const nativeProof = createManagerPeerProofPort({
    hostId: ports.hostId,
    publicPin: ports.publicPin,
    derivePeerSharedKey: ports.derivePeerSharedKey,
    assertSourceTaskCurrent: async (binding) => {
      const stored = sourceTask(binding);
      const authority = await ports.sourceAuthority(stored);
      const expected = managerPeerDigest(stored.approvedEnvelope);
      return {
        assertCurrent() {
          current();
          authority.assertCurrent();
          if (managerPeerDigest(sourceTask(binding).approvedEnvelope) !== expected)
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        },
      };
    },
    assertSourceOperationCurrent: ports.assertSourceOperation,
  });
  const proof = {
    verify: nativeProof.verify,
    async prove(challenge: import("@getpaseo/protocol/manager-peer").ManagerPeerChallenge) {
      const operation = await ports.assertSourceOperation(challenge);
      operation.assertCurrent();
      const result = await nativeProof.prove(challenge);
      operation.assertCurrent();
      return result;
    },
  };
  const service = createManagerPeerService({
    hostId: ports.hostId,
    publicPin: ports.publicPin,
    store: grants,
    proof,
    ports: { ...ports.target, verifyEnrollment: enrollment.verify },
  });
  const rejectKnowledge = (id: string, error: Error) => {
    const item = pendingKnowledge.get(id);
    if (!item) return;
    pendingKnowledge.delete(id);
    clearTimeout(item.timer);
    item.reject(error);
  };
  function targets() {
    const result = new Map<
      string,
      {
        taskId: string;
        managerId: string;
        proposalDigest: string;
        targetHostId: string;
        targetProjectId: string;
        targetWorkspaceId: string;
      }
    >();
    for (const stored of ports.store.listApprovedPeerTasks()) {
      const task = stored.task;
      for (const target of [
        ...task.proposal.steps,
        task.proposal.reviewer,
        ...task.proposal.sources,
      ]) {
        if (
          target.hostId === ports.hostId ||
          links.find(
            task.id,
            task.proposal.digest,
            target.hostId,
            target.projectId,
            target.workspaceId,
          )
        )
          continue;
        result.set(
          managerPeerDigest([
            task.id,
            task.proposal.digest,
            target.hostId,
            target.projectId,
            target.workspaceId,
          ]),
          {
            taskId: task.id,
            managerId: task.managerId,
            proposalDigest: task.proposal.digest,
            targetHostId: target.hostId,
            targetProjectId: target.projectId,
            targetWorkspaceId: target.workspaceId,
          },
        );
      }
    }
    return [...result.values()].slice(0, 100);
  }
  const saveKnowledge = (
    input: Extract<
      import("@getpaseo/protocol/manager-peer-management").ManagerPeerManagementInput,
      { action: "saveKnowledge" }
    >,
  ) => {
    const item = pendingKnowledge.get(input.knowledgeRequestId);
    if (!item || item.targetHostId !== input.targetHostId)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    try {
      item.assertCurrent();
      if (
        input.evidence.length !== item.sources.length ||
        input.evidence.some(
          (e) =>
            e.availability !== "available" ||
            !item.sources.some(
              (s) =>
                s.id === e.sourceId &&
                s.hostId === e.hostId &&
                s.projectId === e.projectId &&
                s.workspaceId === e.workspaceId &&
                s.selectionRevision === e.selectionRevision,
            ),
        )
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      for (const source of item.sources) {
        const evidence = input.evidence.find((e) => e.sourceId === source.id)!;
        selected.set(sourceKey(source), { source, evidence, capturedAt: Date.now() });
      }
      pendingKnowledge.delete(input.knowledgeRequestId);
      clearTimeout(item.timer);
      item.resolve(input.evidence);
    } catch (error) {
      rejectKnowledge(input.knowledgeRequestId, new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID"));
      throw error;
    }
  };
  const management: ManagerPeerManagementHost = {
    async request(value, requestId, context) {
      try {
        current();
        const authority = captureManagerAuthority(ports.authority, {
          ...context,
          assertRequestCurrent: context.assertCurrent,
          requestId,
          origin: "user",
        });
        authority.assertScope({ kind: "host" });
        const input = ManagerPeerManagementInputSchema.parse(value);
        let result: import("@getpaseo/protocol/manager-peer-management").ManagerPeerManagementResult;
        switch (input.action) {
          case "catalogue":
            result = { kind: "catalogue", catalogue: await ports.catalogue(authority) };
            break;
          case "selectedKnowledge":
            result = {
              kind: "knowledge",
              evidence: await ports.selectedKnowledge(input.sourceIds, authority),
            };
            break;
          case "challenge":
            result = { kind: "challenge", challenge: await enrollment.challenge(input, authority) };
            break;
          case "proveEnrollment":
            result = { kind: "proof", proof: await enrollment.prove(input.challenge) };
            break;
          case "enroll":
            result = {
              kind: "binding",
              binding: await service.enroll(input.proof.enrollment, {
                proof: input.proof,
                authority,
              }),
            };
            break;
          case "lookupEnrollment": {
            const grant = grants
              .findAffected({
                sourceHostId: input.proof.enrollment.sourceHostId,
                sourceTaskId: input.proof.enrollment.task.id,
              })
              .find(
                (item) =>
                  item.state === "active" &&
                  item.receipt.targetPrincipal.principalId ===
                    (authority.durablePrincipal?.principalId ?? "local-owner") &&
                  item.receipt.targetPrincipal.generation ===
                    authority.durablePrincipal?.authorityKey &&
                  managerPeerDigest(item.receipt.sourceIssuer) ===
                    managerPeerDigest(input.proof.sourceIssuer) &&
                  managerPeerEnvelopeDigest(item.enrollment) ===
                    managerPeerEnvelopeDigest(input.proof.enrollment),
              );
            if (grant) {
              const checked = await ports.target.currentTarget(grant);
              checked.assertCurrent();
              result = { kind: "binding", binding: grant.binding };
            } else result = { kind: "absent" };
            break;
          }
          case "saveLink": {
            const stored = sourceTask(input.binding);
            const captured = await ports.sourceAuthority(stored);
            captured.assertCurrent();
            authority.assertCurrent();
            links.saveLink(input.binding, input.route);
            captured.assertCurrent();
            ports.changed(input.binding);
            result = { kind: "saved" };
            break;
          }
          case "saveCatalogue":
            links.saveCatalogue(input.catalogue, input.route);
            result = { kind: "saved" };
            break;
          case "pendingEnrollments":
            result = {
              kind: "pending",
              sourceHostId: ports.hostId,
              sourcePin: ports.publicPin,
              targets: targets(),
              knowledge: [...pendingKnowledge].slice(0, 100).map(([id, item]) => ({
                requestId: id,
                targetHostId: item.targetHostId,
                sourceIds: item.sourceIds,
              })),
            };
            break;
          case "saveKnowledge":
            saveKnowledge(input);
            result = { kind: "saved" };
            break;
          case "withdraw": {
            links.withdraw(input.targetHostId);
            for (const [id, item] of pendingKnowledge)
              if (item.targetHostId === input.targetHostId)
                rejectKnowledge(id, new ManagerPeerError("MANAGER_PEER_REVOKED"));
            for (const [key, item] of selected)
              if (item.source.hostId === input.targetHostId) selected.delete(key);
            result = { kind: "saved" };
            break;
          }
        }
        current();
        await authority.recheck();
        authority.assertCurrent();
        return ManagerPeerManagementResultSchema.parse(result);
      } catch (error) {
        const code = ManagerPeerErrorCodeSchema.safeParse(
          error instanceof Error ? error.message : "",
        );
        return { kind: "denied", code: code.success ? code.data : "MANAGER_PEER_ACCESS_DENIED" };
      }
    },
  };
  const readKnowledge = async (
    manager: ManagerIdentity,
    sources: ManagerSelectedSource[],
    authority: ManagerAuthority,
  ) => {
    current();
    authority.assertScope(manager.scope);
    const evidence: ManagerSourceEvidence[] = [];
    for (const hostId of new Set(sources.map((source) => source.hostId))) {
      const currentSources = sources.filter((source) => source.hostId === hostId);
      for (let offset = 0; offset < currentSources.length; offset += 12) {
        const page = currentSources.slice(offset, offset + 12);
        const cached = page.map((source) => selected.get(sourceKey(source)));
        const assertSelected = () => {
          current();
          authority.assertCurrent();
          const actual = links
            .catalogues()
            .flatMap((item) => item.catalogue.projects)
            .flatMap((context) => context.sources);
          if (
            page.some(
              (source) =>
                !actual.some(
                  (candidate) => managerPeerDigest(source) === managerPeerDigest(candidate),
                ),
            )
          )
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        };
        assertSelected();
        if (cached.every((item) => item && Date.now() - item.capturedAt < 5000)) {
          evidence.push(...cached.map((item) => item!.evidence));
          continue;
        }
        if (pendingKnowledge.size >= 100) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const id = randomUUID();
        evidence.push(
          ...(await new Promise<ManagerSourceEvidence[]>((resolve, reject) => {
            const assertCurrent = assertSelected;
            assertCurrent();
            const timer = setTimeout(
              () => rejectKnowledge(id, new ManagerPeerError("MANAGER_PEER_UNAVAILABLE")),
              30000,
            );
            timer.unref();
            pendingKnowledge.set(id, {
              targetHostId: hostId,
              sourceIds: page.map((source) => source.id),
              sources: page,
              assertCurrent,
              resolve,
              reject,
              timer,
            });
            authority.signal?.addEventListener(
              "abort",
              () => rejectKnowledge(id, new ManagerPeerError("MANAGER_PEER_REVOKED")),
              { once: true },
            );
          })),
        );
      }
    }
    current();
    authority.assertCurrent();
    const selectedNow = links
      .catalogues()
      .flatMap((item) => item.catalogue.projects)
      .flatMap((context) => context.sources);
    if (
      sources.some(
        (source) =>
          !selectedNow.some(
            (candidate) => managerPeerDigest(source) === managerPeerDigest(candidate),
          ),
      )
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    return evidence;
  };
  return {
    management,
    enrollment,
    grants,
    links,
    service,
    proof,
    sourceTask,
    readKnowledge,
    close() {
      if (closed) return;
      closed = true;
      for (const id of pendingKnowledge.keys())
        rejectKnowledge(id, new ManagerPeerError("MANAGER_PEER_UNAVAILABLE"));
      service.close();
      enrollment.close();
      grants.close();
      links.close();
    },
  };
}
