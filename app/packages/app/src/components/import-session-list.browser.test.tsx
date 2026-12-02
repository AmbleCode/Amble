import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ImportSessionList } from "./import-session-list.web";

const sessions = Array.from({ length: 500 }, (_, index) => `Session ${index + 1}`);
const keyExtractor = (item: string) => item;
const rowStyle = { height: 88, display: "flex", alignItems: "center" } as const;
const listHeader = <div>Import sessions</div>;
const listFooter = <button type="button">Load more</button>;
const renderItem = (item: string) => (
  <button type="button" style={rowStyle}>
    {item}
  </button>
);

test("long import lists keep focus while paging and reach the last session and footer", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.cssText = "height:600px;width:390px;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRoot(container);
  const render = (data: string[]) =>
    act(() =>
      root.render(
        <ImportSessionList
          data={data}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          header={listHeader}
          footer={listFooter}
        />,
      ),
    );
  try {
    render(sessions);
    await expect
      .element(page.getByRole("button", { name: "Session 1", exact: true }))
      .toBeVisible();
    expect(container.querySelectorAll("[data-session-key]").length).toBeLessThan(30);
    const first = page.getByRole("button", { name: "Session 1", exact: true });
    await first.click();
    await userEvent.keyboard("{PageDown}");
    await userEvent.keyboard("{End}");
    await expect
      .element(page.getByRole("button", { name: "Session 500", exact: true }))
      .toBeVisible();
    expect(document.activeElement?.textContent).toBe("Session 1");
    await userEvent.keyboard("{Home}");
    await expect.element(first).toBeVisible();
    render(["Filtered session"]);
    await expect.element(page.getByRole("button", { name: "Filtered session" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Load more" })).toBeVisible();
    expect(container.querySelectorAll("[data-session-key]").length).toBe(1);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
