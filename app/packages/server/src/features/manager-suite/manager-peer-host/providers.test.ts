/** Real host/queue/native timeline/content/outcome owners; deterministic provider boundary. */
import { expect, onTestFinished, test, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createReceivingHost, receivingReport } from "./fixtures.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function queueState(source: Awaited<ReturnType<typeof createReceivingHost>>) {
  return source.queue.store
    .list()
    .map((batch) => batch.tasks.map((row) => ({ phase: row.phase, reason: row.reason })));
}

test.each(["codex", "opencode", "custom-adapter", "claude"])(
  "%s coordinates a saved team through task delegation, independent review and a separate outcome after client closure",
  async (provider) => {
    const directory = await createTempDir("manager-provider-host-", { cleanup: "manual" });
    const disposals: Array<() => Promise<void>> = [];
    onTestFinished(async () => {
      for (const dispose of disposals.toReversed()) await dispose();
      await removeTempDir(directory);
    });
    let release!: () => void;
    const work = new Promise<void>((resolve) => {
      release = resolve;
    });
    onTestFinished(() => release());
    const source = await createReceivingHost(
      directory,
      "host",
      () => work,
      (dispose) => disposals.push(dispose),
      () => {},
      async () => {},
      { provider, startQueue: true },
    );
    const resolved = await source.control({ action: "resolve", scope: { kind: "host" } });
    const managerId = resolved.manager.id;
    expect((await source.storage.get(resolved.manager.agentId))?.provider).toBe(provider);
    const placement = {
      hostId: source.hostId,
      projectId: source.projectId,
      workspaceId: source.workspaceId,
    };
    const saved = await source.control({
      action: "saveTeam",
      managerId,
      team: {
        id: "reports",
        name: "Report team",
        purpose: "Verified year reports",
        scope: { kind: "project", hostId: source.hostId, projectId: source.projectId },
        members: ["writer", "reviewer"].map((id) => ({
          id,
          role: id,
          purpose: "Report",
          resource: source.resource,
          placements: [],
        })),
      },
    });
    const team = saved.teams[0];
    const proposed = await source.control({
      action: "propose",
      managerId,
      request: "Save the two-year report",
      proposal: {
        title: "Year report",
        outcome: "Report contains both approved year values",
        projects: [{ ...placement, name: "Reports", hostName: source.hostId }],
        teamId: team.id,
        teamName: team.name,
        teamPurpose: team.purpose,
        sources: [],
        sourceEvidence: [],
        manifestRevision: 0,
        steps: [
          {
            ...placement,
            id: "write",
            specialistId: "writer",
            title: "Save report",
            objective: `Save report.txt containing these approved values:\n${receivingReport}`,
            resource: source.resource,
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: ["report.txt"],
            completionCriteria: ["Both years"],
          },
        ],
        reviewer: {
          ...placement,
          specialistId: "reviewer",
          role: "Reviewer",
          resource: source.resource,
          criteria: ["Both years"],
        },
        limits: { maxConcurrentWorkers: 2, runningSeconds: null, reportedCostUsd: null },
        output: { ...placement, path: "report.txt" },
      },
    });
    const task = proposed.tasks[0];
    expect(source.calls).toHaveLength(0);
    await source.control({
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    });
    source.closeMain();
    release();
    await vi.waitFor(
      () => {
        const current = source.host.store.getTask(task.id, "owner")?.task;
        if (current?.state === "needs_input")
          throw new Error(
            JSON.stringify({
              state: current.state,
              failure: current.failure,
              review: current.review,
              calls: source.calls.map((call) => ({
                coordinator: call.coordinator,
                prompt: call.prompt.slice(0, 80),
              })),
              queue: queueState(source),
            }),
          );
        expect(current?.state).toBe("complete");
      },
      { timeout: 5000, interval: 20 },
    );
    const complete = source.host.store.getTask(task.id, "owner")!.task;
    expect(complete.review?.status).toBe("passed");
    expect(await readFile(path.join(source.projectRoot, "report.txt"), "utf8")).toBe(
      receivingReport,
    );
    const writer = source.calls.find(
      (call) => !call.coordinator && !call.prompt.includes("REFERENCE DATA:"),
    )!;
    const reviewer = source.calls.find((call) => call.prompt.includes("REFERENCE DATA:"))!;
    const outcome = source.calls.find((call) => call.coordinator)!;
    expect(new Set([writer.sessionId, reviewer.sessionId, outcome.sessionId]).size).toBe(3);
    expect(outcome.prompt).toContain("Check whether this reviewed result");
    expect(source.host.store.execution.listOutcomeAttempts(task.id, "owner")).toMatchObject([
      { state: "completed" },
    ]);
    expect(source.ordinary).toEqual([]);
  },
);
