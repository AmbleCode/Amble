import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { i18n as testI18n } from "@/i18n/i18next";
import { WorkspaceProjectControls } from "./workspace-project-controls";

void testI18n;

const container = document.createElement("div");
container.style.cssText = "padding:100px 20px; background:#fafafa";
document.body.append(container);
const root = createRoot(container);

function render(hideLabels: boolean) {
  flushSync(() =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <button type="button">before</button>
        <WorkspaceProjectControls
          serverId="host"
          workspaceId="school"
          mobile={false}
          scopeKey="school"
          scripts={[]}
          hideLabels={hideLabels}
          onOpenRemoteDesktop={vi.fn()}
        />
      </>,
    ),
  );
}
afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("the remote desktop button explains itself on hover and keyboard focus", async () => {
  await page.viewport(1100, 700);
  render(true);
  const button = page.getByRole("button", { name: "Remote Desktop" });
  await button.hover();
  await expect.element(page.getByTestId("workspace-remote-desktop-button-tooltip")).toBeVisible();
  await page.getByRole("button", { name: "before" }).click();
  await userEvent.keyboard("{Tab}");
  await expect.element(button).toHaveFocus();
  await expect.element(page.getByTestId("workspace-remote-desktop-button-tooltip")).toBeVisible();
});
