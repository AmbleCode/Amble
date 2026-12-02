/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { i18n as testI18n } from "@/i18n/i18next";
import { WorkspaceProjectControls } from "./workspace-project-controls";

void testI18n;

vi.mock("@/features/app-development/app-preview/project-tools/index", () => ({
  WorkspaceProjectTools: () => <div>Project applications</div>,
}));
vi.mock("./workspace-scripts-button", () => ({
  WorkspaceScriptsButton: () => <div>Run command</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    accessibilityLabel,
  }: React.PropsWithChildren<{ onPress?: () => void; accessibilityLabel: string }>) => (
    <button type="button" aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
afterEach(cleanup);
const common = {
  serverId: "host",
  workspaceId: "school",
  mobile: false,
  scopeKey: "school",
};
const tasks = [{ scriptName: "test", type: "script" }] as WorkspaceScriptPayload[];

test("ordinary projects replace command controls with an explicitly opened authorized desktop", () => {
  const open = vi.fn();
  const view = render(
    <WorkspaceProjectControls {...common} scripts={[]} onOpenRemoteDesktop={open} />,
  );
  expect(view.queryByText("Run command")).toBeNull();
  expect(view.queryByText("Project applications")).toBeNull();
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Remote Desktop" }));
  expect(open).toHaveBeenCalledOnce();
});

test("no desktop action appears without its authorized callback", () => {
  const view = render(<WorkspaceProjectControls {...common} scripts={[]} />);
  expect(view.queryByRole("button", { name: "Remote Desktop" })).toBeNull();
});

test("task-only projects retain command launch without preview chrome", () => {
  const view = render(<WorkspaceProjectControls {...common} scripts={tasks} />);
  expect(view.getByText("Run command")).toBeTruthy();
  expect(view.queryByText("Manage app previews")).toBeNull();
});

test("compact layouts leave command launch with the workspace owner", () => {
  const view = render(<WorkspaceProjectControls {...common} scripts={tasks} mobile />);
  expect(view.queryByText("Manage app previews")).toBeNull();
  expect(view.queryByText("Run command")).toBeNull();
});
