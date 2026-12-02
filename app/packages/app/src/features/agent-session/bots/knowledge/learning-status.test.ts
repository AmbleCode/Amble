import { describe, expect, it } from "vitest";
import type { SongKnowledgeSnapshot } from "@getpaseo/protocol/song-knowledge";
import { learningStatusView, ENROLLMENT_UNAVAILABLE_CODE } from "./learning-status";

function snapshot(
  policy: { learning: boolean },
  enrollment: { enabled: boolean; epoch: string | null; sequence: number | null },
): SongKnowledgeSnapshot {
  return {
    generation: 0,
    binding: {
      agentId: "a",
      dotId: "d",
      revision: 1,
      pageBindingRevision: 1,
      policy: { research: true, memory: true, skillDelivery: false, ...policy },
      enrollment: { id: "e", createdAt: 1, ...enrollment },
    },
    latestCapture: null,
    archive: [],
    memories: [],
    proposals: [],
  } as SongKnowledgeSnapshot;
}

describe("learning status", () => {
  it("is loading, then unavailable with the real code", () => {
    expect(learningStatusView(null, null).kind).toBe("loading");
    const failed = learningStatusView(null, "SONG_KNOWLEDGE_UNAVAILABLE");
    expect(failed.kind).toBe("unavailable");
    expect(failed.code).toBe("SONG_KNOWLEDGE_UNAVAILABLE");
  });

  it("offers a new learning conversation when this one can never enroll", () => {
    const late = learningStatusView(
      snapshot({ learning: true }, { enabled: false, epoch: "e1", sequence: 12 }),
      null,
    );
    expect(late.kind).toBe("not-enrolled");
    expect(late.canStartNew).toBe(true);
    const off = learningStatusView(
      snapshot({ learning: false }, { enabled: false, epoch: "e1", sequence: 0 }),
      null,
    );
    expect(off.kind).toBe("off-late");
    expect(off.canStartNew).toBe(true);
  });

  it("does not offer a new conversation to something already enrolled", () => {
    const view = learningStatusView(
      snapshot({ learning: true }, { enabled: true, epoch: "e1", sequence: 0 }),
      null,
    );
    expect(view.kind).toBe("enrolled");
    expect(view.canStartNew).toBe(false);
    const off = learningStatusView(
      snapshot({ learning: false }, { enabled: true, epoch: "e1", sequence: 0 }),
      null,
    );
    expect(off.kind).toBe("off-enrolled");
    expect(off.canStartNew).toBe(false);
  });

  it("says plainly when the computer cannot read conversation state, with the code and no start action", () => {
    const stored = learningStatusView(
      snapshot({ learning: true }, { enabled: false, epoch: null, sequence: null }),
      null,
    );
    expect(stored.kind).toBe("host-cannot-enroll");
    expect(stored.code).toBe(ENROLLMENT_UNAVAILABLE_CODE);
    expect(stored.canStartNew).toBe(false);
    const refused = learningStatusView(null, ENROLLMENT_UNAVAILABLE_CODE);
    expect(refused.kind).toBe("host-cannot-enroll");
  });
});
