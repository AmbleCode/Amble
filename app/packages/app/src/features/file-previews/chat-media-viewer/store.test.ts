import { describe, expect, it } from "vitest";
import { useChatMediaViewerStore } from "./store";

describe("chat media viewer store", () => {
  it("opens one media request at a time and closes back to the conversation", () => {
    useChatMediaViewerStore.getState().close();
    expect(useChatMediaViewerStore.getState().request).toBeNull();

    useChatMediaViewerStore.getState().open({
      serverId: "server-1",
      workspaceRoot: "/Users/test/project",
      path: "output/shot.png",
      kind: "image",
      label: "shot.png",
    });

    expect(useChatMediaViewerStore.getState().request).toMatchObject({
      kind: "image",
      path: "output/shot.png",
    });

    useChatMediaViewerStore.getState().close();
    expect(useChatMediaViewerStore.getState().request).toBeNull();
  });
});
