import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { BarChartArgs, TableArgs } from "@getpaseo/protocol/bot-generative-results";
import { BarChartCard, TableCard } from "./cards";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    String(values?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const roots: Array<() => void> = [];
afterEach(() => {
  for (const unmount of roots.splice(0)) unmount();
});

async function mount(element: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  roots.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const byId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
  const click = (id: string) => act(async () => byId(id).click());
  return { container, byId, click };
}

const unchecked: BarChartArgs = {
  title: "Revenue",
  basis: "own-knowledge",
  points: [
    { label: "Sales", value: 1200 },
    { label: "Support", value: 45 },
  ],
};

test("a chart shows every value as text and says when the figures are unchecked", async () => {
  const { container } = await mount(<BarChartCard value={unchecked} />);
  expect(container.textContent).toContain("Sales");
  expect(container.textContent).toContain((1200).toLocaleString());
  expect(container.textContent).toContain("Not checked");
});

const teams: TableArgs = {
  title: "Teams",
  basis: "read",
  sources: [{ title: "Report", url: "https://example.com/r" }],
  columns: ["Team", "Hours"],
  rows: [{ cells: ["B", 2] }, { cells: ["A", 10] }],
};

test("a source address is shown as text and is not a link", async () => {
  const { container, click } = await mount(<TableCard value={teams} />);
  expect(container.textContent).toContain("Report (https://example.com/r)");
  expect(container.querySelector("a")).toBeNull();
  await click("bot-generative-sort-1");
  expect(container.textContent!.indexOf("B")).toBeLessThan(container.textContent!.indexOf("A10"));
  await click("bot-generative-sort-1");
  expect(container.textContent!.indexOf("A10")).toBeLessThan(container.textContent!.indexOf("B2"));
});
