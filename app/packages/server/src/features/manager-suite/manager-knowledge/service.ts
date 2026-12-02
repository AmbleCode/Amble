import {
  ManagerSourceEvidenceSchema,
  type ManagerSourceEvidence,
} from "@getpaseo/protocol/manager";
import { admitManagerKnowledge } from "./admission.js";
import {
  ManagerKnowledgeError,
  type ManagerKnowledgePorts,
  type ManagerKnowledgeRequest,
} from "./contracts.js";
import { MANAGER_KNOWLEDGE_LIMITS as limits } from "./formats.js";
import { boundManagerPassages } from "./passages.js";
import {
  emptyManagerSourceEvidence,
  managerKnowledgeDigest,
  readManagerSource,
  recheckManagerReadSource,
  type ManagerReadSource,
} from "./source.js";

/** A content snapshot key, not a source revision or an authority token. */
export function managerSourceEvidenceDigest(evidence: ManagerSourceEvidence): string {
  const { readAt: _readAt, ...stable } = ManagerSourceEvidenceSchema.parse(evidence);
  return managerKnowledgeDigest(JSON.stringify(stable));
}

/** Selected, bounded reads only. Queue, project registration and host authority remain injected. */
export class ManagerKnowledgeService {
  private readonly active = new Set<AbortController>();
  private readonly pending = new Set<Promise<ManagerSourceEvidence[]>>();
  private closed = false;
  constructor(private readonly ports: ManagerKnowledgePorts) {}

  close(): void {
    this.closed = true;
    for (const controller of this.active) controller.abort();
  }

  async settled(): Promise<void> {
    await Promise.allSettled(this.pending);
  }

  async extractSelected(request: ManagerKnowledgeRequest): Promise<ManagerSourceEvidence[]> {
    if (this.closed) throw new ManagerKnowledgeError("stale");
    const controller = new AbortController();
    this.active.add(controller);
    const signal = request.signal
      ? AbortSignal.any([controller.signal, request.signal])
      : controller.signal;
    const operation = this.extract({ ...request, signal });
    this.pending.add(operation);
    try {
      return await operation;
    } catch (error) {
      if (error instanceof ManagerKnowledgeError) throw error;
      throw new ManagerKnowledgeError(signal.aborted ? "stale" : "failed");
    } finally {
      this.active.delete(controller);
      this.pending.delete(operation);
    }
  }

  private async extract(request: ManagerKnowledgeRequest): Promise<ManagerSourceEvidence[]> {
    const admission = await admitManagerKnowledge(this.ports, request);
    const output: ManagerSourceEvidence[] = [];
    const reads: ManagerReadSource[] = [];
    let remainingBytes: number = limits.totalBytes;
    let remainingCharacters: number = limits.totalCharacters;
    let remainingPassages: number = limits.passages;
    for (const source of admission.sources) {
      await admission.current();
      try {
        const read = await readManagerSource(this.ports, admission, source, remainingBytes);
        remainingBytes -= read.byteCount;
        const bounded = boundManagerPassages(read.evidence);
        const passages = bounded.passages
          .slice(0, remainingPassages)
          .map((passage) => {
            const text = passage.text.slice(0, Math.max(0, remainingCharacters));
            remainingCharacters -= text.length;
            return { locator: passage.locator, text };
          })
          .filter((passage) => passage.text.length > 0);
        read.evidence.limited ||=
          bounded.limited ||
          passages.length !== bounded.passages.length ||
          passages.some((passage, index) => passage.text !== bounded.passages[index]!.text);
        read.evidence.passages = passages;
        remainingPassages -= passages.length;
        reads.push(read);
        output.push(read.evidence);
      } catch (error) {
        await admission.current();
        output.push({
          ...emptyManagerSourceEvidence(source, request.manifestRevision),
          availability: error instanceof ManagerKnowledgeError ? error.availability : "failed",
          limited: remainingBytes < 1,
        });
      }
    }
    for (const read of reads) {
      try {
        await recheckManagerReadSource(this.ports, admission, read);
      } catch (error) {
        await admission.current();
        Object.assign(read.evidence, {
          availability: error instanceof ManagerKnowledgeError ? error.availability : "denied",
          passages: [],
        });
        delete read.evidence.digest;
        delete read.evidence.revision;
        delete read.evidence.connectionGeneration;
        delete read.evidence.readAt;
      }
    }
    await admission.current();
    for (const read of reads) {
      if (read.evidence.availability !== "available") continue;
      read.authority.assertCurrent();
      this.ports.assertSnapshotCurrent(read.source, read.evidence);
    }
    admission.assertCurrent();
    return output.map((evidence) => ManagerSourceEvidenceSchema.parse(evidence));
  }

  async revalidateSelected(
    request: ManagerKnowledgeRequest,
    previous: readonly ManagerSourceEvidence[],
  ): Promise<ManagerSourceEvidence[]> {
    if (
      previous.length !== request.sourceIds.length ||
      new Set(previous.map((item) => item.sourceId)).size !== previous.length
    )
      throw new ManagerKnowledgeError("stale");
    const current = await this.extractSelected(request);
    return current.map((evidence) => {
      const old = previous.find((item) => item.sourceId === evidence.sourceId);
      if (
        !old ||
        evidence.availability !== "available" ||
        managerSourceEvidenceDigest(old) !== managerSourceEvidenceDigest(evidence)
      ) {
        evidence.availability = "stale";
        evidence.passages = [];
      }
      return evidence;
    });
  }
}

export function createManagerKnowledgeService(
  ports: ManagerKnowledgePorts,
): ManagerKnowledgeService {
  return new ManagerKnowledgeService(ports);
}
