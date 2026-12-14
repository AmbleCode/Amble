// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAllByRole } from "@testing-library/dom";
import { i18n as testI18n } from "@/i18n/i18next";
import { DEFAULT_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH } from "@/stores/panel-store";
import { SidebarProjectEmptyState } from "./empty-states";

// App sources compile against the classic JSX runtime, which expects React on the global.
beforeEach(() => vi.stubGlobal("React", React));

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];

afterEach(async () => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
  await testI18n.changeLanguage("en");
});

async function mountEmptyState(
  language: string,
  width: number,
  props: React.ComponentProps<typeof SidebarProjectEmptyState> = {},
): Promise<HTMLElement> {
  await testI18n.changeLanguage(language);

  const container = document.createElement("div");
  container.style.width = `${width}px`;
  // Match the workspace list's horizontal inset around the rows.
  container.style.paddingInline = "6px";
  container.style.boxSizing = "border-box";
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<SidebarProjectEmptyState {...props} />));
  mounted.push({ root, container });

  const list = container.querySelector('[data-testid="sidebar-project-empty-state"]');
  if (!(list instanceof HTMLElement)) {
    throw new Error("SidebarProjectEmptyState did not render its rows");
  }
  return list;
}

function expectRowsInsideList(list: HTMLElement) {
  const listRect = list.getBoundingClientRect();
  const rows = getAllByRole(list, "button");

  expect(rows).toHaveLength(2);
  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(listRect.left);
    expect(rect.right).toBeLessThanOrEqual(listRect.right);

    // The row must keep its name and description readable, without clipping.
    const text = document.createRange();
    text.selectNodeContents(row);
    for (const fragment of Array.from(text.getClientRects())) {
      expect(fragment.left).toBeGreaterThanOrEqual(rect.left);
      expect(fragment.right).toBeLessThanOrEqual(rect.right);
      expect(fragment.top).toBeGreaterThanOrEqual(rect.top);
      expect(fragment.bottom).toBeLessThanOrEqual(rect.bottom);
    }
  }
}

describe("SidebarProjectEmptyState", () => {
  const cases = [
    "ar",
    "de",
    "en",
    "es",
    "fr",
    "id",
    "it",
    "ja",
    "ko",
    "pl",
    "pt-BR",
    "ru",
    "tr",
    "uk",
    "zh-CN",
    "zh-TW",
  ].flatMap((language) =>
    [MIN_SIDEBAR_WIDTH, DEFAULT_SIDEBAR_WIDTH].map((width) => ({
      language,
      width,
    })),
  );
  it.each(cases)(
    "keeps both rows readable ($language, $width px sidebar)",
    async ({ language, width }) => {
      expectRowsInsideList(await mountEmptyState(language, width));
    },
  );

  it("draws two plain rows, Add project first, with no card around them", async () => {
    const list = await mountEmptyState("en", DEFAULT_SIDEBAR_WIDTH);
    const [addProject, importSession] = getAllByRole(list, "button");
    expect(addProject.textContent).toBe("Add projectOpen a folder or repo");
    expect(importSession.textContent).toBe("Import sessionContinue a past agent session");
    expect(importSession.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      addProject.getBoundingClientRect().bottom,
    );
    expect(getComputedStyle(list).borderTopWidth).toBe("0px");
    expect(list.textContent).not.toContain("No projects yet");
  });

  it("runs the action of the pressed row", async () => {
    const onAddProject = vi.fn();
    const onImportSession = vi.fn();
    const list = await mountEmptyState("en", DEFAULT_SIDEBAR_WIDTH, {
      onAddProject,
      onImportSession,
    });
    const [addProject, importSession] = getAllByRole(list, "button");
    act(() => addProject.click());
    act(() => importSession.click());
    expect(onAddProject).toHaveBeenCalledTimes(1);
    expect(onImportSession).toHaveBeenCalledTimes(1);
  });
});
