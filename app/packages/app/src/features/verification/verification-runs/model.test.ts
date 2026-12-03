import { expect, it } from "vitest";
import { sanitizeVerificationRun } from "./model";
import { verificationFixture } from "./fixtures";

it("retains only exact scoped canonical references, never inline bytes or attachment capabilities", () => {
  const row = verificationFixture();
  const ref = {
    ...row.scope,
    serverName: "Computer",
    agentId: "agent",
    agentTitle: "Conversation",
    projectName: "Project",
    workspaceName: "Workspace",
    archived: false,
    key: "screenshot-reference",
    mentionedAt: 1792152000000,
    cursor: { epoch: "epoch", seq: 5 },
    artifact: {
      kind: "screenshot",
      id: "image",
      label: "Screenshot",
      dataUri: "private-inline-image",
      metadata: { storageKey: "private-capability" },
    },
  };
  const saved = sanitizeVerificationRun({ ...row, conversationId: "agent", artifacts: [ref] })!;
  expect(saved.artifacts).toHaveLength(1);
  expect(saved.artifacts[0]!.cursor).toEqual(ref.cursor);
  expect(JSON.stringify(saved)).not.toContain("private-");
  for (const changed of [
    { serverId: "foreign" },
    { workspaceId: "foreign" },
    { projectId: "foreign" },
    { cwd: "/other" },
    { agentId: "foreign" },
    { cursor: undefined },
  ]) {
    expect(
      sanitizeVerificationRun({
        ...row,
        conversationId: "agent",
        artifacts: [{ ...ref, ...changed }],
      })!.artifacts,
    ).toEqual([]);
  }
});
