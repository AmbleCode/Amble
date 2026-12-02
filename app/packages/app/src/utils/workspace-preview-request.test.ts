import { beforeEach, describe, expect, it } from "vitest";
import {
  requestWorkspacePreview,
  useWorkspacePreviewRequestStore,
} from "./workspace-preview-request";

describe("workspace preview request store", () => {
  beforeEach(() => {
    useWorkspacePreviewRequestStore.getState().reset();
  });

  it("stores a request with its workspace target", () => {
    requestWorkspacePreview({
      serverId: "srv-1",
      workspaceId: "ws-1",
      scriptName: "preview",
    });

    const request = useWorkspacePreviewRequestStore.getState().request;
    expect(request).toMatchObject({
      serverId: "srv-1",
      workspaceId: "ws-1",
      scriptName: "preview",
    });
    expect(request?.createdAt).toBeTypeOf("number");
  });

  it("replaces an earlier request so only the newest target opens", () => {
    requestWorkspacePreview({ serverId: "srv-1", workspaceId: "ws-1", scriptName: "preview" });
    requestWorkspacePreview({ serverId: "srv-1", workspaceId: "ws-2", scriptName: "api" });

    const state = useWorkspacePreviewRequestStore.getState();
    expect(state.request?.workspaceId).toBe("ws-2");
    expect(state.request?.scriptName).toBe("api");
  });

  it("consumes only the request id that was handled", () => {
    requestWorkspacePreview({ serverId: "srv-1", workspaceId: "ws-1", scriptName: "preview" });
    const request = useWorkspacePreviewRequestStore.getState().request;

    useWorkspacePreviewRequestStore.getState().consumePreviewRequest((request?.id ?? 0) + 1);
    expect(useWorkspacePreviewRequestStore.getState().request).not.toBeNull();

    useWorkspacePreviewRequestStore.getState().consumePreviewRequest(request?.id ?? 0);
    expect(useWorkspacePreviewRequestStore.getState().request).toBeNull();
  });
});
