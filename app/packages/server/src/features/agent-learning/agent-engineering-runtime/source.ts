import {
  readProjectReviewSource,
  type ProjectReviewSourceAccess,
} from "../../review/project-review/index.js";
import type { RunEvidenceSource } from "../../verification/run-evidence/index.js";
import { EngineeringRuntimeError } from "./contracts.js";

/** Coalesces in-flight reads only; the existing review owner retains all source/FS/Git logic. */
export function createEngineeringRuntimeSource(
  access: ProjectReviewSourceAccess,
  readOwner = readProjectReviewSource,
) {
  let disposed = false,
    generation = 0;
  let pending: {
    generation: number;
    controller: AbortController;
    promise: Promise<RunEvidenceSource>;
  } | null = null;
  const guard = () => {
    if (disposed || !access.current())
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_DENIED");
  };
  const authorize = async () => {
    guard();
    if (!(await access.authorize(false)))
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_DENIED");
    guard();
  };
  return {
    async read(): Promise<RunEvidenceSource> {
      await authorize();
      const token = generation;
      if (pending && pending.generation !== token)
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_CHANGED");
      if (!pending) {
        const controller = new AbortController();
        const promise = readOwner(access, controller.signal).finally(() => {
          if (pending?.promise === promise) pending = null;
        });
        pending = { generation: token, controller, promise };
      }
      let value: RunEvidenceSource;
      try {
        value = await pending.promise;
      } catch {
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_UNAVAILABLE");
      }
      await authorize();
      if (token !== generation)
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_CHANGED");
      return { ...value };
    },
    invalidate() {
      generation++;
      pending?.controller.abort();
    },
    dispose() {
      disposed = true;
      generation++;
      pending?.controller.abort();
    },
    async settled() {
      await pending?.promise.catch(() => {});
    },
  };
}
