import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";

export async function copyDesignRequest(request = "", commentId?: string): Promise<void> {
  const { currentDesignId, comments, pushToast } = useCodesignStore.getState();
  const notes = comments.filter(
    (comment) =>
      comment.designId === currentDesignId &&
      comment.kind === "edit" &&
      comment.status === "pending" &&
      (commentId === undefined || comment.id === commentId),
  );
  const brief = [
    request.trim(),
    notes.length
      ? `Read the pending review comments with list_design_comments. Address these comments and mark them resolved with resolve_design_comment after saving: ${notes.map((note) => note.id).join(", ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const host = globalThis as unknown as {
    codesignAmbleCopyRequest?: (artifactId: string | null, request: string) => Promise<void>;
  };
  try {
    if (!host.codesignAmbleCopyRequest) throw new Error("Workspace handoff is unavailable.");
    await host.codesignAmbleCopyRequest(currentDesignId, brief);
    pushToast({ variant: "success", title: "Request copied. Paste it into Amble workspace chat." });
  } catch (cause) {
    pushToast({
      variant: "error",
      title: cause instanceof Error ? cause.message : "Could not copy the request.",
    });
  }
}
