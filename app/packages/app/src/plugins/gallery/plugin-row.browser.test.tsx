// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { PluginRow } from "./plugin-row";

const container = document.createElement("div");
container.style.width = "720px";
document.body.appendChild(container);
const root = createRoot(container);

afterAll(() => root.unmount());

function renderRow(onPress = vi.fn(), onInstall = vi.fn()) {
  flushSync(() =>
    root.render(
      <PluginRow
        name="Writer"
        description="Drafts release notes."
        meta="Amble · 1.0.0"
        onPress={onPress}
        accessibilityLabel="Writer"
        testID="plugin-row-under-test"
      >
        <button type="button" data-testid="row-install" onClick={onInstall}>
          Install
        </button>
      </PluginRow>,
    ),
  );
  return { onPress, onInstall };
}

test("the row button and its trailing control are siblings, never nested buttons", async () => {
  renderRow();
  expect(container.querySelectorAll("button button")).toHaveLength(0);
  await expect.element(page.getByRole("button", { name: "Writer" })).toBeVisible();
  await expect.element(page.getByTestId("row-install")).toBeVisible();
});

test("clicking the row opens it and clicking the trailing control does not", async () => {
  const { onPress, onInstall } = renderRow();
  await page.getByTestId("plugin-row-under-test").click();
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(onInstall).not.toHaveBeenCalled();

  await page.getByTestId("row-install").click();
  expect(onInstall).toHaveBeenCalledTimes(1);
  expect(onPress).toHaveBeenCalledTimes(1);
});
