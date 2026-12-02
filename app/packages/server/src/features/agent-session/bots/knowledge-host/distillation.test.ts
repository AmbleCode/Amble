import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { createBotsKnowledgeHost } from "./index.js";
import type { BotsKnowledgeAccess } from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";

it("configured collection rechecks the current source page grant/revision instead of trusting archived state", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "amble-song-distill-host-"));
  try {
    let sourceRevision = 1;
    let sourceSpaces = ["space"];
    let configured = true;
    const pages = {
      execute: async () => ({
        type: "bindings",
        bindings: [
          { agentId: "source", dotId: "dot", revision: sourceRevision, spaceIds: sourceSpaces },
          { agentId: "learner", dotId: "dot", revision: 1, spaceIds: ["space"] },
        ],
      }),
    } as unknown as BotsPagesService;
    const host = createBotsKnowledgeHost({
      directory: temporary,
      pages,
      authorizeAgent: async () => true,
      readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
      resolveAgentProject: async () => undefined,
      canDistill: async (_access, learner, dot) =>
        configured && learner === "learner" && dot === "dot",
    });
    const owner: BotsKnowledgeAccess = {
      actor: "owner",
      ownerId: "owner",
      authorize: async () => true,
      authorizeAgent: async () => true,
    };
    const access = (agentId: string): BotsKnowledgeAccess => ({
      ...owner,
      actor: "agent",
      agentId,
    });
    const policy = { learning: true, research: true, memory: false, skillDelivery: false };
    for (const agentId of ["source", "learner"])
      await host.service.execute(owner, {
        action: "bind_policy",
        agentId,
        expectedRevision: 0,
        policy,
      });
    const capture = await host.service.execute(access("source"), {
      action: "record_research",
      agentId: "source",
      requestId: "capture",
      draft: {
        title: "Evidence",
        query: "Documentation",
        brief: "Original evidence",
        sources: [{ title: "Docs", url: "https://example.com", excerpt: "Evidence" }],
        status: "complete",
        limitations: [],
        errorCode: null,
      },
    });
    if (capture.type !== "capture") throw Error("fixture");
    await host.service.execute(owner, {
      action: "archive_capture",
      agentId: "source",
      captureId: capture.capture.id,
      archived: true,
    });
    expect(
      (await host.service.readLearningEvidence(access("learner"), "learner")).captures,
    ).toHaveLength(1);
    sourceRevision = 2;
    expect(
      (await host.service.readLearningEvidence(access("learner"), "learner")).captures,
    ).toHaveLength(0);
    sourceRevision = 1;
    sourceSpaces = [];
    expect(
      (await host.service.readLearningEvidence(access("learner"), "learner")).captures,
    ).toHaveLength(0);
    sourceSpaces = ["space"];
    configured = false;
    expect(
      (await host.service.readLearningEvidence(access("learner"), "learner")).captures,
    ).toHaveLength(0);
  } finally {
    // The exact disposable mkdtemp path above is the only recursive cleanup target.
    await rm(temporary, { recursive: true, force: true });
  }
});
