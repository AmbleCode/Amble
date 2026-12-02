import { expect, it, vi } from "vitest";
import type {
  SongLearningRequest,
  SongLearningResult,
  SongSkillPublicationPreview,
} from "@getpaseo/protocol/song-learning";
import { createBotsSkillPublication } from "./skill-publication-model";
const preview: SongSkillPublicationPreview = {
  proposalId: "proposal",
  proposalDigest: "a".repeat(64),
  name: "Reviewed skill",
  bundleDigest: "b".repeat(64),
  files: [
    { path: "SKILL.md", content: "Approved definition", digest: "c".repeat(64) },
    { path: "references/guide.md", content: "Exact companion\n", digest: "d".repeat(64) },
  ],
};
function fixture() {
  let current = true;
  let fail = false;
  const request = vi.fn(async (input: SongLearningRequest): Promise<SongLearningResult> => {
    if (fail) throw Error("connection detail must not leak");
    if (input.action === "preview_publication") return { type: "publication-preview", preview };
    return {
      type: "published",
      skill: {
        id: "skill",
        dotId: "dot",
        proposalId: "proposal",
        proposalDigest: preview.proposalDigest,
        name: preview.name,
        content: preview.files[0]!.content,
        files: preview.files.slice(1),
        digest: preview.bundleDigest,
        publishedAt: 1,
        withdrawn: false,
      },
    };
  });
  const model = createBotsSkillPublication(
    { agentId: "agent", proposalId: "proposal", proposalDigest: preview.proposalDigest },
    { request, isCurrent: () => current },
  );
  return {
    model,
    request,
    revoke: () => {
      current = false;
    },
    fail: () => {
      fail = true;
    },
    recover: () => {
      fail = false;
    },
  };
}
it("requires an explicit host preview, invalidates it on edits, and publishes only exact reviewed companions", async () => {
  const f = fixture();
  await f.model.publish(preview);
  expect(f.request).not.toHaveBeenCalled();
  f.model.edit(
    JSON.stringify(preview.files.slice(1).map(({ path, content }) => ({ path, content }))),
  );
  await f.model.preview();
  const reviewed = f.model.getSnapshot().preview!;
  expect(f.request).toHaveBeenCalledWith(
    expect.objectContaining({ action: "preview_publication" }),
  );
  f.model.edit("[]");
  expect(f.model.getSnapshot().preview).toBeNull();
  await f.model.publish(reviewed);
  expect(f.request).toHaveBeenCalledTimes(1);
  await f.model.preview();
  await f.model.publish(f.model.getSnapshot().preview!);
  expect(f.request).toHaveBeenLastCalledWith({
    action: "publish",
    agentId: "agent",
    proposalId: "proposal",
    expectedDigest: preview.proposalDigest,
    expectedBundleDigest: preview.bundleDigest,
    files: [{ path: "references/guide.md", content: "Exact companion\n" }],
  });
  expect(f.model.getSnapshot().published?.id).toBe("skill");
});
it("retains the authored draft and exact retry identity after uncertain publication without leaking exceptions", async () => {
  const f = fixture();
  f.model.edit('[{"path":"guide.md","content":"draft"}]');
  await f.model.preview();
  const reviewed = f.model.getSnapshot().preview!;
  f.fail();
  await f.model.publish(reviewed);
  expect(f.model.getSnapshot()).toMatchObject({
    draft: '[{"path":"guide.md","content":"draft"}]',
    preview: reviewed,
    error: "SONG_LEARNING_UNAVAILABLE",
  });
  const failed = f.request.mock.calls.at(-1)![0];
  f.recover();
  await f.model.publish(reviewed);
  expect(f.request.mock.calls.at(-1)![0]).toEqual(failed);
});
it("denies invalid paths/binary text before RPC and suppresses late wrong-target or changed-proposal previews", async () => {
  const f = fixture();
  for (const draft of [
    "not JSON",
    '[{"path":"../secret","content":"text"}]',
    JSON.stringify([{ path: "binary.md", content: "\u0000" }]),
  ]) {
    f.model.edit(draft);
    await f.model.preview();
    expect(f.model.getSnapshot().error).toBe("SONG_LEARNING_INVALID");
  }
  expect(f.request).not.toHaveBeenCalled();
  f.model.edit("[]");
  f.request.mockImplementationOnce(async () => {
    f.revoke();
    return { type: "publication-preview", preview };
  });
  await f.model.preview();
  expect(f.model.getSnapshot().preview).toBeNull();
  const g = fixture();
  g.request.mockImplementationOnce(async () => ({
    type: "publication-preview",
    preview: { ...preview, proposalId: "other" },
  }));
  await g.model.preview();
  expect(g.model.getSnapshot().error).toBe("SONG_LEARNING_REVIEW_CHANGED");
});
