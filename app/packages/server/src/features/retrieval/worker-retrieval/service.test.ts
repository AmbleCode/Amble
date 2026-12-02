import { describe, expect, it, vi } from "vitest";
import { createWorkerRetrievalService, WorkerRetrievalDependencyError } from "./index.js";
const scope = { projectId: "p", workspaceId: "w", agentId: "a" };
const packet = {
  objective: "Fix the reconnect bug",
  ownedArea: "connection",
  knownFiles: ["src/connect.ts"],
  decisions: ["Keep pairing authority"],
  evidenceNeeded: ["reconnect regression test", "current transport decision"],
};
const citation = {
  path: "src/connect.ts",
  line: 12,
  revision: "r1",
  text: "function reconnect() {}",
};
describe("bounded worker retrieval", () => {
  it("refines without repeating earlier rounds and reports missing optional search", async () => {
    const lexical = vi.fn(async () => [citation]);
    const validate = vi.fn(async () => {});
    const service = createWorkerRetrievalService({ authorize() {}, search: { lexical }, validate });
    const start = await service.start(scope, packet);
    const first = await service.round(scope, start.id, "reconnect", ["lexical", "semantic"]);
    expect(first.results[0]).toMatchObject({ ...citation, channel: "lexical" });
    expect(first.missingDependencies).toContainEqual(
      expect.objectContaining({ requirement: "semantic search" }),
    );
    await service.round(scope, start.id, "reconnect test", ["lexical"]);
    const last = await service.round(scope, start.id, "transport decision", ["lexical"]);
    expect(lexical).toHaveBeenCalledTimes(3);
    expect(last.results).toHaveLength(1);
    expect(last.limitReached).toBe(true);
    await expect(service.round(scope, start.id, "again", ["lexical"])).rejects.toThrow(
      "WORKER_RETRIEVAL_LIMIT",
    );
    const finish = await service.finish(scope, start.id, [
      "docs/transport.md unavailable on this host",
    ]);
    expect(finish.missingDependencies).toContainEqual(
      expect.objectContaining({ requirement: "docs/transport.md unavailable on this host" }),
    );
    expect(validate).toHaveBeenCalledTimes(4);
  });
  it("refuses traversal, mismatched projects and source outputs without revisions", async () => {
    const service = createWorkerRetrievalService({
      authorize() {},
      search: { lexical: async () => [{ ...citation, revision: "" }] },
      validate: async () => {},
    });
    await expect(
      service.start(scope, { ...packet, knownFiles: ["../../private.ts"] }),
    ).rejects.toThrow("WORKER_RETRIEVAL_PACKET_INVALID");
    const start = await service.start(scope, packet);
    await expect(
      service.round({ ...scope, projectId: "other" }, start.id, "reconnect", ["lexical"]),
    ).rejects.toThrow("WORKER_RETRIEVAL_UNAVAILABLE");
    await expect(service.round(scope, start.id, "reconnect", ["lexical"])).rejects.toThrow(
      "WORKER_RETRIEVAL_SOURCE_INVALID",
    );
  });
  it("suppresses revoked access during search and stale citations at delivery", async () => {
    let allowed = true;
    const service = createWorkerRetrievalService({
      authorize() {
        if (!allowed) throw new Error("DENIED");
      },
      search: {
        lexical: async () => {
          allowed = false;
          return [citation];
        },
      },
      validate: async () => {},
    });
    const start = await service.start(scope, packet);
    await expect(service.round(scope, start.id, "reconnect", ["lexical"])).rejects.toThrow(
      "DENIED",
    );
    const changed = createWorkerRetrievalService({
      authorize() {},
      search: { lexical: async () => [citation] },
      validate: async () => {
        throw new Error("SOURCE_CHANGED");
      },
    });
    const next = await changed.start(scope, packet);
    await expect(changed.round(scope, next.id, "reconnect", ["lexical"])).rejects.toThrow(
      "SOURCE_CHANGED",
    );
  });
  it("bounds output without cutting a cited passage and never claims sufficiency", async () => {
    const service = createWorkerRetrievalService({
      authorize() {},
      search: {
        lexical: async () =>
          Array.from({ length: 30 }, (_, index) => ({
            ...citation,
            line: index + 1,
            text: "x".repeat(1600),
          })),
      },
      validate: async () => {},
    });
    const start = await service.start(scope, packet);
    const result = await service.round(scope, start.id, "reconnect", ["lexical"]);
    expect(result.limitReached).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(result.results))).toBeLessThanOrEqual(24 * 1024);
    expect(result.results.every((item) => item.text.length === 1600)).toBe(true);
    expect(
      result.missingDependencies.some((item) => item.requirement === packet.evidenceNeeded[0]),
    ).toBe(true);
  });
  it("owns disposal and suppresses late results", async () => {
    let resolve!: (value: (typeof citation)[]) => void;
    const service = createWorkerRetrievalService({
      authorize() {},
      search: {
        lexical: () =>
          new Promise((done) => {
            resolve = done;
          }),
      },
      validate: async () => {},
    });
    const start = await service.start(scope, packet);
    const pending = service.round(scope, start.id, "reconnect", ["lexical"]);
    await vi.waitFor(() => expect(resolve).toBeDefined());
    service.close();
    resolve([citation]);
    await expect(pending).rejects.toThrow("WORKER_RETRIEVAL_UNAVAILABLE");
  });
  it("reports precise bounded dependency recovery without exposing raw source errors", async () => {
    const service = createWorkerRetrievalService({
      authorize() {},
      search: {
        knowledge: async () => {
          throw new WorkerRetrievalDependencyError("source_unavailable", "docs/transport.md");
        },
      },
      validate: async () => {},
    });
    const start = await service.start(scope, packet);
    const report = await service.round(scope, start.id, "reconnect", ["knowledge"]);
    expect(report.missingDependencies).toContainEqual({
      requirement: "Selected Knowledge source: docs/transport.md",
      reason:
        "The selected source could not be read under current access. Restore that source or explicitly select another document in Knowledge.",
    });
    const deniedPath = new WorkerRetrievalDependencyError(
      "source_unavailable",
      "C:/private/credentials.txt",
    );
    expect(deniedPath.requirement).toBe("Selected Knowledge source");
    const missingRepository = new WorkerRetrievalDependencyError("repository_unavailable");
    expect(missingRepository.requirement).toBe("Canonical repository Memory owner");
  });
});
