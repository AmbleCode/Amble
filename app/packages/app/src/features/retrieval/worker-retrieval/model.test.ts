import { describe, expect, it, vi } from "vitest";
import {
  openWorkerRetrieval,
  retrievalResultKey,
  type WorkerRetrievalReport,
  type WorkerRetrievalClient,
} from "./model";
const scope = { projectId: "p", workspaceId: "w", agentId: "a" };
const report: WorkerRetrievalReport = {
  id: "retrieval",
  scope,
  packet: {
    objective: "Fix reconnect",
    ownedArea: "transport",
    knownFiles: [],
    decisions: [],
    evidenceNeeded: ["regression test"],
  },
  rounds: [],
  results: [
    { path: "src/connect.ts", line: 5, revision: "r1", channel: "lexical", text: "reconnect()" },
  ],
  missingDependencies: [
    { requirement: "current transport decision", reason: "Source unavailable" },
  ],
  limitReached: false,
  limits: { rounds: 3, results: 30, bytes: 24576 },
};
function setup() {
  const client: WorkerRetrievalClient = {
    startWorkerRetrieval: vi.fn(async () => report),
    runWorkerRetrievalRound: vi.fn(async () => report),
    finishWorkerRetrieval: vi.fn(async () => report),
  };
  const model = openWorkerRetrieval(scope, client);
  model.set("objective", "Fix reconnect");
  model.set("ownedArea", "transport");
  model.set("evidenceNeeded", "regression test");
  return { model, client };
}
describe("worker retrieval draft integration", () => {
  it("uses explicit current citations and includes exact missing dependencies", async () => {
    const { model, client } = setup();
    await model.start();
    model.set("query", "reconnect");
    await model.round();
    model.select(retrievalResultKey(report.results[0]));
    const use = vi.fn(async () => {});
    await model.use(use);
    expect(client.finishWorkerRetrieval).toHaveBeenCalledWith(scope, report.id, [
      "regression test",
    ]);
    expect(use).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("src/connect.ts:5; revision r1"),
        files: [],
      }),
    );
    expect(use).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Missing dependency: current transport decision"),
      }),
    );
  });
  it("does not insert revoked results, and preserves assignment drafts on connection replacement", async () => {
    const { model, client } = setup();
    await model.start();
    model.select(retrievalResultKey(report.results[0]));
    vi.mocked(client.finishWorkerRetrieval).mockRejectedValue(new Error("WORKER_RETRIEVAL_DENIED"));
    const use = vi.fn(async () => {});
    await model.use(use);
    expect(use).not.toHaveBeenCalled();
    model.configure(null, true);
    expect(model.getState().objective).toBe("Fix reconnect");
    expect(model.getState().report).toBeNull();
  });
  it("ignores a late round after the retained panel closes", async () => {
    const { model, client } = setup();
    await model.start();
    let resolve!: (value: WorkerRetrievalReport) => void;
    vi.mocked(client.runWorkerRetrievalRound).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = model.round();
    model.close();
    resolve({ ...report, id: "late" });
    await pending;
    expect(model.getState().report?.id).toBe("retrieval");
  });
});
