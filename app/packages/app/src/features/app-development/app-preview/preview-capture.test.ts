import { beforeEach, describe, expect, it } from "vitest";
import { usePreviewCaptureStore } from "./preview-capture";

const capture = {
  serverId: "host",
  workspaceId: "workspace",
  dataUrl: "data:image/jpeg;base64,aW1hZ2U=",
};

describe("preview capture store", () => {
  beforeEach(() => {
    usePreviewCaptureStore.getState().clearHeld();
    usePreviewCaptureStore.getState().closeCrop();
  });
  it("holds and clears a capture for its workspace", () => {
    usePreviewCaptureStore.getState().setHeld(capture);
    expect(usePreviewCaptureStore.getState().held).toEqual(capture);
    usePreviewCaptureStore.getState().clearHeld();
    expect(usePreviewCaptureStore.getState().held).toBeNull();
  });
  it("opens and closes the crop editor capture", () => {
    usePreviewCaptureStore.getState().openCrop(capture);
    expect(usePreviewCaptureStore.getState().crop).toEqual(capture);
    usePreviewCaptureStore.getState().closeCrop();
    expect(usePreviewCaptureStore.getState().crop).toBeNull();
  });
});
