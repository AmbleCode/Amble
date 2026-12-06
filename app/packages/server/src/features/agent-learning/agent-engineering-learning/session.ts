import { createHash } from "node:crypto";
import {
  ProjectSkillEffectivenessRequestSchema,
  SkillEffectivenessResultSchema,
  type ProjectSkillEffectivenessRequest,
  type ProjectSkillEffectivenessResponse,
} from "@getpaseo/protocol/skill-effectiveness";
import type { SkillEffectivenessService } from "../skill-effectiveness/index.js";
import type { LearningProjectAccess } from "./contracts.js";
import { authorize } from "./storage.js";
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function createProjectSkillEffectivenessSession(ports: {
  authorize(request: ProjectSkillEffectivenessRequest): Promise<LearningProjectAccess | null>;
  service(access: LearningProjectAccess): SkillEffectivenessService;
  emit(response: ProjectSkillEffectivenessResponse): void;
}) {
  const lifetime = new AbortController();
  let pending = 0;
  const proofs = new WeakMap<
    ProjectSkillEffectivenessResponse,
    {
      access: LearningProjectAccess;
      service: SkillEffectivenessService;
      hash: string;
      admitted: boolean;
      checking: boolean;
      signal: AbortSignal;
    }
  >();
  return {
    async handle(raw: ProjectSkillEffectivenessRequest, requestSignal?: AbortSignal) {
      if (lifetime.signal.aborted) throw new Error("SKILL_EFFECTIVENESS_DENIED");
      if (pending >= 4) throw new Error("SKILL_EFFECTIVENESS_BUSY");
      pending++;
      const requestLifetime = AbortSignal.any([
        lifetime.signal,
        ...(requestSignal ? [requestSignal] : []),
      ]);
      try {
        const base = await ports.authorize(raw);
        if (!base || requestLifetime.aborted) throw new Error("SKILL_EFFECTIVENESS_DENIED");
        await authorize(base);
        const parsed = ProjectSkillEffectivenessRequestSchema.safeParse(raw);
        if (!parsed.success || parsed.data.projectId !== base.projectId)
          throw new Error("SKILL_EFFECTIVENESS_INVALID");
        const signal = AbortSignal.any([requestLifetime, ...(base.signal ? [base.signal] : [])]);
        const access: LearningProjectAccess = {
          projectId: base.projectId,
          root: base.root,
          signal,
          current: () => !signal.aborted && base.current(),
          authorize: async (write) =>
            !signal.aborted &&
            base.current() &&
            (await base.authorize(write)) &&
            !signal.aborted &&
            base.current(),
        };
        await authorize(access);
        const service = ports.service(access);
        const result = SkillEffectivenessResultSchema.parse(
          await service.execute(access, parsed.data.request),
        );
        if (!(await access.authorize())) throw new Error("SKILL_EFFECTIVENESS_DENIED");
        const response: ProjectSkillEffectivenessResponse = {
          type: "project.skill_effectiveness.response",
          payload: { projectId: base.projectId, requestId: parsed.data.requestId, result },
        };
        proofs.set(response, {
          access,
          service,
          hash: digest(response),
          admitted: false,
          checking: false,
          signal,
        });
        ports.emit(response);
      } finally {
        pending--;
      }
    },
    async authorizeReply(response: ProjectSkillEffectivenessResponse) {
      const proof = proofs.get(response);
      if (
        !proof ||
        proof.admitted ||
        proof.checking ||
        proof.signal.aborted ||
        digest(response) !== proof.hash
      )
        return false;
      proof.checking = true;
      try {
        await authorize(proof.access);
        await proof.service.assertResponseCurrent(proof.access, response.payload.result);
        proof.admitted =
          !proof.signal.aborted &&
          proof.access.current() &&
          (await proof.service.responseCurrent(response.payload.result)) &&
          digest(response) === proof.hash;
        return proof.admitted;
      } catch {
        proofs.delete(response);
        return false;
      }
    },
    async consumeReply(response: ProjectSkillEffectivenessResponse) {
      const proof = proofs.get(response);
      proofs.delete(response);
      return (
        !!proof?.admitted &&
        !proof.signal.aborted &&
        proof.access.current() &&
        (await proof.service.responseCurrent(response.payload.result)) &&
        digest(response) === proof.hash
      );
    },
    dispose() {
      lifetime.abort();
    },
  };
}
