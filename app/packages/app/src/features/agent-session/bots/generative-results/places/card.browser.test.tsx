import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { openExternalUrl } from "@/utils/open-external-url";
import { PlacesCard } from "./card";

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

vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));

// The map's own page and sandbox have their own tests; this checks when the card asks for it.
vi.mock("@/html-frame", () => ({
  HtmlFrame: ({ testID }: { testID?: string }) =>
    React.createElement("div", { "data-testid": testID }),
}));

const roots: Array<() => void> = [];
afterEach(() => {
  for (const unmount of roots.splice(0)) unmount();
  vi.mocked(openExternalUrl).mockClear();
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

const vienna = {
  title: "Vienna",
  caption: "Two stops",
  basis: "read" as const,
  sources: [{ title: "City guide" }],
  places: [
    {
      name: "Café Central",
      address: "Herrengasse 14",
      lat: 48.2104,
      lon: 16.3656,
      rating: { value: 4.6, count: 1200, source: "Guide" },
      note: "Go early.",
    },
    { name: "Albertina", lat: 48.2047, lon: 16.3683 },
  ],
  route: { from: 0, to: 1, mode: "walking" as const },
};

test("the card names every place and asks for a map only when pressed", async () => {
  const { container, byId, click } = await mount(<PlacesCard value={vienna} />);
  expect(container.textContent).toContain("Café Central");
  expect(container.textContent).toContain("4.6");
  expect(container.textContent).toContain("Go early.");
  expect(byId("bot-generative-map")).toBeNull();
  await click("bot-generative-map-toggle");
  expect(byId("bot-generative-map")).not.toBeNull();
  expect(container.textContent).toContain("OpenTopoMap");
  await click("bot-generative-map-toggle");
  expect(byId("bot-generative-map")).toBeNull();
});

test("directions open OpenStreetMap with the two places, and nothing is routed here", async () => {
  const { click } = await mount(<PlacesCard value={vienna} />);
  await click("bot-generative-directions");
  expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(
    "https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=48.210400%2C16.365600%3B48.204700%2C16.368300",
  );
});

test("a place without coordinates opens a search, and has no map to show", async () => {
  const { container, byId, click } = await mount(
    <PlacesCard
      value={{
        title: "Lunch",
        basis: "given",
        places: [{ name: "Naschmarkt", address: "Vienna" }],
      }}
    />,
  );
  expect(byId("bot-generative-map-toggle")).toBeNull();
  await click("bot-generative-open");
  expect(openExternalUrl).toHaveBeenCalledWith(
    "https://www.openstreetmap.org/search?query=Naschmarkt%2C%20Vienna",
  );
  expect(container.textContent).not.toContain("OpenTopoMap");
});
