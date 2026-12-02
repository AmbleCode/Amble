import { describe, expect, it } from "vitest";
import type { AttachmentMetadata } from "@/attachments/types";
import {
  AGENT_ARTIFACT_KINDS,
  AGENT_ARTIFACT_KIND_LABELS,
  isWorkspaceArtifact,
  projectAgentArtifacts,
  type AgentArtifactGenerated,
  type AgentArtifactItem,
  type AgentArtifactTier,
  type AgentArtifactUpload,
} from "./projection";

const metadata: AttachmentMetadata = {
  id: "shot-1",
  mimeType: "image/png",
  storageType: "desktop-file",
  storageKey: "/tmp/app-screenshot.png",
  fileName: "app-screenshot.png",
  byteSize: 1024,
  createdAt: 1_700_000_000_000,
};

function upload(id: string): AgentArtifactUpload {
  return {
    id,
    label: `${id}.mp4`,
    mimeType: "video/mp4",
    byteSize: 2048,
    path: `/home/user/.paseo/uploads/${id}/${id}.mp4`,
  };
}

function generated(id: string, tier: AgentArtifactTier): AgentArtifactGenerated {
  return {
    id,
    label: `${id}.md`,
    mimeType: "application/octet-stream",
    path: `docs/${id}.md`,
    cwd: "/repo",
    tier,
  };
}

describe("projectAgentArtifacts", () => {
  it("lists only the linked kinds this feature presents", () => {
    expect([...AGENT_ARTIFACT_KINDS]).toEqual([
      "generated",
      "working",
      "screenshot",
      "recording",
      "file",
    ]);
    expect(AGENT_ARTIFACT_KIND_LABELS).toEqual({
      generated: "Created by agent",
      working: "Working files",
      screenshot: "Screenshots",
      recording: "Recordings",
      file: "Files",
    });
  });

  it("returns no buckets when nothing was linked", () => {
    expect(projectAgentArtifacts({})).toEqual([]);
  });

  it("omits empty kinds instead of rendering unavailable states", () => {
    const buckets = projectAgentArtifacts({
      screenshots: [{ id: "shot-1", label: "app-screenshot.png", metadata }],
    });
    expect(buckets.map((bucket) => bucket.kind)).toEqual(["screenshot"]);
  });

  it("keeps the fixed kind order regardless of source order", () => {
    const buckets = projectAgentArtifacts({
      files: [upload("f1")],
      recordings: [upload("r1")],
      screenshots: [{ id: "shot-1", label: "app-screenshot.png", metadata }],
    });
    expect(buckets.map((bucket) => bucket.kind)).toEqual(["screenshot", "recording", "file"]);
  });

  it("tags each item with its kind and preserves source order and identity", () => {
    const buckets = projectAgentArtifacts({
      recordings: [upload("r1"), upload("r2")],
    });
    expect(buckets).toHaveLength(1);
    expect(buckets[0]).toMatchObject({ kind: "recording" });
    expect(buckets[0].items.map((item) => item.id)).toEqual(["r1", "r2"]);
    expect(buckets[0].items[0]).toMatchObject({ kind: "recording", label: "r1.mp4" });
  });

  it("splits agent-created files into deliverables and working files, deliverables first", () => {
    const buckets = projectAgentArtifacts({
      generated: [generated("tracker", "working"), generated("spec", "deliverable")],
    });

    expect(buckets.map((bucket) => bucket.kind)).toEqual(["generated", "working"]);
    expect(buckets[0].items.map((item) => item.id)).toEqual(["spec"]);
    expect(buckets[1].items.map((item) => item.id)).toEqual(["tracker"]);
    expect(buckets[0].items[0]).toMatchObject({ kind: "generated", cwd: "/repo" });
    expect(buckets[1].items[0]).toMatchObject({ kind: "working" });
  });
});

describe("isWorkspaceArtifact", () => {
  it("covers both agent-created tiers and excludes uploads and screenshots", () => {
    const workspace: AgentArtifactItem[] = [
      { kind: "generated", ...generated("a", "deliverable") },
      { kind: "working", ...generated("b", "working") },
    ];
    for (const item of workspace) {
      expect(isWorkspaceArtifact(item)).toBe(true);
    }
    expect(isWorkspaceArtifact({ kind: "file", ...upload("f1") })).toBe(false);
    expect(
      isWorkspaceArtifact({ kind: "screenshot", id: "shot-1", label: "a.png", metadata }),
    ).toBe(false);
  });
});
