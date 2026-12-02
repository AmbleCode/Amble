import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { useNativePreviewSheet } from "./use-native-preview-sheet";

vi.mock("./native-preview-sheet", () => ({
  NativePreviewSheet: (props: {
    visible: boolean;
    workspaceId: string;
    projectId: string;
    onClose(): void;
  }) => (
    <div
      data-testid="native-preview-sheet"
      data-visible={props.visible}
      data-workspace={props.workspaceId}
      data-project={props.projectId}
    />
  ),
}));

function Harness(props: { focused: boolean; workspaceId: string; projectId: string }) {
  const { open, content } = useNativePreviewSheet({
    isRouteFocused: props.focused,
    platform: "ios",
    serverId: "host",
    workspaceId: props.workspaceId,
    projectId: props.projectId,
  });
  return (
    <>
      <button type="button" onClick={open}>
        Open
      </button>
      {content}
    </>
  );
}

test("resets native preview ownership across route and workspace changes", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (props: React.ComponentProps<typeof Harness>) =>
    act(async () => root.render(<Harness {...props} />));

  try {
    await render({ focused: true, workspaceId: "workspace-1", projectId: "project-1" });
    await act(async () => {
      (container.querySelector("button") as HTMLButtonElement).click();
    });
    expect(container.querySelector("[data-visible='true']")?.getAttribute("data-workspace")).toBe(
      "workspace-1",
    );

    await render({ focused: true, workspaceId: "workspace-2", projectId: "project-2" });
    expect(container.querySelector("[data-visible='true']")).toBeNull();
    expect(
      container
        .querySelector("[data-testid='native-preview-sheet']")
        ?.getAttribute("data-workspace"),
    ).toBe("workspace-2");

    await render({ focused: false, workspaceId: "workspace-2", projectId: "project-2" });
    await render({ focused: true, workspaceId: "workspace-2", projectId: "project-2" });
    expect(container.querySelector("[data-visible='true']")).toBeNull();

    await act(async () => {
      (container.querySelector("button") as HTMLButtonElement).click();
    });
    expect(container.querySelector("[data-visible='true']")?.getAttribute("data-project")).toBe(
      "project-2",
    );
  } finally {
    root.unmount();
    container.remove();
  }
});
