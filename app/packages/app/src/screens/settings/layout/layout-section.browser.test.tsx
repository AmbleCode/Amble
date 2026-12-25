import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { LayoutSection } from "./layout-section";

vi.mock("@/desktop/browser/settings/browser-data-section", () => ({
  BrowserDataSection: () => null,
}));

const fixture = vi.hoisted(() => ({
  updateSettings: vi.fn(),
  settings: {} as Record<string, unknown>,
}));
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppSettings: () => ({ settings: fixture.settings, updateSettings: fixture.updateSettings }),
}));

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
  fixture.settings = {
    openInSidePane: {},
    pullRequestOpenLocation: "explorer",
    serviceUrlBehavior: "ask",
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});

afterAll(() => {
  act(() => root.unmount());
  container.remove();
});

test("General's Open location section shows its six rows and leaves service URLs to Browser", async () => {
  await act(async () => {
    root.render(<LayoutSection />);
  });
  const section = container.querySelector('[data-testid="settings-general-layout"]');
  expect(section).not.toBeNull();
  for (const id of [
    "explorerFiles",
    "diffs",
    "chatFiles",
    "diffFiles",
    "subagents",
    "pullRequests",
  ]) {
    expect(
      container.querySelector(`[data-testid="settings-layout-${id}"]`),
      `row ${id}`,
    ).not.toBeNull();
  }
  expect(container.querySelector('[data-testid="settings-layout-serviceUrls"]')).toBeNull();
});
