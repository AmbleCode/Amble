import type { FileObserver } from "../../../server/file-observer/index.js";
import {
  readProjectReviewSource,
  type ProjectReviewSourceAccess,
} from "../../review/project-review/index.js";
import {
  sameEvidenceSource,
  type RunEvidenceSource,
} from "../../verification/run-evidence/index.js";
import { EngineeringRuntimeError } from "./contracts.js";
import { createEngineeringRuntimeSource } from "./source.js";

interface SourceSubscription {
  unsubscribe(): void | Promise<void>;
}
export interface EngineeringSourceObservationPorts {
  /** Existing host FileObserver, including policy files. No new filesystem implementation. */
  subscribe: FileObserver["subscribe"];
  /** Existing Git metadata/configuration owner, when it lives outside the selected root. */
  metadata?(changed: () => void): Promise<SourceSubscription>;
}
const known = (value: RunEvidenceSource) =>
  value.revision !== null && value.policyRevision !== null;

/** Advisory observation lifetime. Quiet filesystem events never prove task success or atomicity. */
export function createEngineeringObservedSource(
  access: ProjectReviewSourceAccess,
  ports: EngineeringSourceObservationPorts,
  readOwner = readProjectReviewSource,
) {
  const reader = createEngineeringRuntimeSource(access, readOwner);
  let disposed = false,
    generation = 0,
    healthy = false;
  let observed: RunEvidenceSource | null = null;
  let lastRead: { value: RunEvidenceSource; generation: number } | null = null;
  let subscription: SourceSubscription | null = null,
    metadata: SourceSubscription | null = null;
  let refresh: Promise<RunEvidenceSource> | null = null;
  const closing = new Set<Promise<void>>();
  const guard = () => {
    if (disposed || !access.current())
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_SOURCE_DENIED");
  };
  const invalidate = () => {
    generation++;
    observed = null;
    reader.invalidate();
  };
  const close = (value: SourceSubscription | null) => {
    if (!value) return;
    const pending = Promise.resolve()
      .then(() => value.unsubscribe())
      .then(() => undefined)
      .catch(() => {})
      .finally(() => {
        closing.delete(pending);
      });
    closing.add(pending);
  };
  const retireWatches = () => {
    healthy = false;
    close(subscription);
    close(metadata);
    subscription = null;
    metadata = null;
  };
  const read = async () => {
    guard();
    const value = await reader.read();
    guard();
    if (lastRead && !sameEvidenceSource(lastRead.value, value)) {
      generation++;
      observed = null;
    }
    lastRead = { value: { ...value }, generation };
    return { ...value };
  };
  return {
    read,
    /** Only the explicit inspection boundary calls this; native events and egress never rescan/setup. */
    refresh(): Promise<RunEvidenceSource> {
      if (refresh) return refresh;
      refresh = (async () => {
        const before = await read();
        if (!known(before)) {
          observed = null;
          return before;
        }
        const token = generation;
        if (!subscription) {
          let failed = false;
          try {
            const created = await ports.subscribe(access.root, (error, events) => {
              if (disposed) return;
              if (error || events.length) invalidate();
              if (error) {
                failed = true;
                retireWatches();
              }
            });
            if (disposed) {
              close(created);
              guard();
            }
            if (failed) {
              close(created);
              throw new Error("AGENT_ENGINEERING_SOURCE_WATCH_UNAVAILABLE");
            }
            subscription = created;
            if (ports.metadata) {
              const createdMetadata = await ports.metadata(invalidate);
              if (disposed) {
                close(createdMetadata);
                guard();
              }
              metadata = createdMetadata;
            }
            if (failed) throw new Error("AGENT_ENGINEERING_SOURCE_WATCH_UNAVAILABLE");
            healthy = true;
          } catch {
            invalidate();
            retireWatches();
            guard();
            return read();
          }
        }
        const after = await read();
        if (healthy && token === generation && known(after) && sameEvidenceSource(before, after))
          observed = { ...after };
        else observed = null;
        return after;
      })().finally(() => {
        refresh = null;
      });
      return refresh;
    },
    observed(): RunEvidenceSource | null {
      return !disposed && healthy && access.current() && observed ? { ...observed } : null;
    },
    current(source: RunEvidenceSource): boolean {
      return (
        !disposed &&
        access.current() &&
        !!lastRead &&
        lastRead.generation === generation &&
        sameEvidenceSource(lastRead.value, source)
      );
    },
    generation: () => generation,
    invalidate,
    dispose() {
      if (!disposed) {
        disposed = true;
        invalidate();
        retireWatches();
        reader.dispose();
      }
    },
    async settled() {
      await Promise.allSettled([refresh, reader.settled()]);
      while (closing.size) await Promise.allSettled(closing);
    },
  };
}
