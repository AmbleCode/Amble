import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { StarterTour } from "./starter-tour";
import { STARTER_SUGGESTIONS } from "./model";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name));
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const roots: Array<() => void> = [];
afterEach(() => {
  for (const unmount of roots.splice(0)) unmount();
});

async function mount(disabled: boolean) {
  const pick = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<StarterTour disabled={disabled} pick={pick} />));
  roots.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return { container, pick };
}

test("choosing a starter hands its request to the composer and sends nothing", async () => {
  const { container, pick } = await mount(false);
  const buttons = container.querySelectorAll('[role="button"]');
  expect(buttons).toHaveLength(STARTER_SUGGESTIONS.length);
  expect(container.textContent).toContain("Browse Google Maps");
  const browser = container.querySelector('[data-testid="song-starter-browser"]') as HTMLElement;
  await act(async () => browser.click());
  expect(pick).toHaveBeenCalledTimes(1);
  expect(pick).toHaveBeenCalledWith(STARTER_SUGGESTIONS[1]?.message);
});

test("a disabled composer leaves the starters inert", async () => {
  const { container, pick } = await mount(true);
  const search = container.querySelector('[data-testid="song-starter-search"]') as HTMLElement;
  await act(async () => search.click());
  expect(pick).not.toHaveBeenCalled();
});
