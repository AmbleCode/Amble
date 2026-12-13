/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WorkspaceComposerAttachment } from "@/attachments/types";
import { composerWorkspaceAttachment } from "./workspace";

function reviewAttachment(): WorkspaceComposerAttachment {
  return {
    kind: "review",
    reviewDraftKey: "review:draft-1",
    commentCount: 1,
    attachment: {
      type: "review",
      mimeType: "application/paseo-review",
      cwd: "/repo",
      mode: "uncommitted",
      baseRef: null,
      comments: [],
    },
  } as WorkspaceComposerAttachment;
}

function renderBinding(workspaceAttachments: readonly WorkspaceComposerAttachment[]) {
  return renderHook(() =>
    composerWorkspaceAttachment.useBinding({ normalAttachments: [], workspaceAttachments }),
  );
}

describe("workspace review pill in the composer", () => {
  it("hides when the user removes it and comes back once a send completes", () => {
    const review = reviewAttachment();
    const attachments = [review];
    const { result } = renderBinding(attachments);
    expect(result.current.selectedAttachments).toEqual([review]);

    let handled = false;
    act(() => {
      handled = result.current.removeAttachment({
        selectedAttachments: result.current.selectedAttachments,
        index: 0,
      });
    });
    expect(handled).toBe(true);
    expect(result.current.selectedAttachments).toEqual([]);
    expect(result.current.buildOutgoingAttachments([])).toEqual([]);

    act(() => result.current.completeSubmit({ result: "failed", outgoingAttachments: [] }));
    expect(result.current.selectedAttachments).toEqual([review]);
  });

  it("is hidden while its send is in flight and stays attached to the outgoing message", () => {
    const review = reviewAttachment();
    const attachments = [review];
    const { result } = renderBinding(attachments);
    const outgoing = result.current.buildOutgoingAttachments([]);
    expect(outgoing).toEqual([review]);

    act(() => result.current.beginSubmit(outgoing));
    expect(result.current.selectedAttachments).toEqual([]);

    act(() => result.current.completeSubmit({ result: "failed", outgoingAttachments: outgoing }));
    expect(result.current.selectedAttachments).toEqual([review]);
  });
});
