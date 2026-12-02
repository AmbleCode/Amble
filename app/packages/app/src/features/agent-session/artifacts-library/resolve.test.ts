import { expect, it, vi } from "vitest";
import { collectLibraryArtifacts, streamFromArtifactPage, type ArtifactContext } from "./model";
import { timelinePage } from "./fixtures";
import { resolveLibraryArtifact } from "./resolve";

const context: ArtifactContext = {
  serverId: "mac",
  serverName: "Mac",
  agentId: "agent",
  agentTitle: "Report",
  projectId: "project",
  projectName: "Project",
  workspaceId: "ws",
  workspaceName: "Review",
  cwd: "/repo",
  archived: false,
};

it("reauthorizes a saved screenshot reference and reads its bytes only on selection", async () => {
  const page = timelinePage(4, {
    type: "user_message",
    messageId: "message",
    text: "",
    images: [{ data: "aW1hZ2U=", mimeType: "image/png" }],
  });
  const entry = collectLibraryArtifacts(context, streamFromArtifactPage(page))[0];
  expect(JSON.stringify(entry)).not.toContain("aW1hZ2U=");
  const fetchAgentTimeline = vi.fn().mockResolvedValue(page);
  const artifact = await resolveLibraryArtifact(
    {
      serverId: "mac",
      serverName: "Mac",
      client: { fetchAgentTimeline, fetchAgentHistory: vi.fn() },
    },
    entry,
  );
  expect(fetchAgentTimeline).toHaveBeenCalledWith("agent", {
    direction: "after",
    projection: "canonical",
    limit: 1,
    cursor: { epoch: "epoch", seq: 3 },
  });
  expect(artifact).toMatchObject({ kind: "screenshot", dataUri: "data:image/png;base64,aW1hZ2U=" });
});

it("refuses a different host, denied read, or obsolete source epoch without a fallback", async () => {
  const entry = collectLibraryArtifacts(context, streamFromArtifactPage(timelinePage()))[0];
  const client = {
    fetchAgentTimeline: vi.fn().mockRejectedValue(new Error("Denied")),
    fetchAgentHistory: vi.fn(),
  };
  await expect(
    resolveLibraryArtifact({ serverId: "other", serverName: "Other", client }, entry),
  ).rejects.toThrow("ARTIFACT_UNAVAILABLE");
  expect(client.fetchAgentTimeline).not.toHaveBeenCalled();
  await expect(
    resolveLibraryArtifact({ serverId: "mac", serverName: "Mac", client }, entry),
  ).rejects.toThrow("Denied");
  client.fetchAgentTimeline.mockResolvedValue(timelinePage(1, undefined, { epoch: "new" }));
  await expect(
    resolveLibraryArtifact({ serverId: "mac", serverName: "Mac", client }, entry),
  ).rejects.toThrow("ARTIFACT_UNAVAILABLE");
  expect(client.fetchAgentHistory).not.toHaveBeenCalled();
});
