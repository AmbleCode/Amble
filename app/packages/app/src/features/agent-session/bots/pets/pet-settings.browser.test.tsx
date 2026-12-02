import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { PetSettings } from "./pet-settings.web";
import { usePetPrefsStore } from "./pet-prefs-store";
import { OFFERED_PETS, petChoiceId } from "./petdex";

// The real switch animates colours from the theme, which this test does not need: it is the
// settings logic under test, so a plain button stands in with the same props.
vi.mock("@/components/ui/switch", () => ({
  Switch: (props: {
    value: boolean;
    onValueChange?: (value: boolean) => void;
    testID?: string;
    accessibilityLabel?: string;
  }) =>
    createElement("button", {
      type: "button",
      "data-testid": props.testID,
      "aria-label": props.accessibilityLabel,
      "aria-checked": props.value,
      onClick: () => props.onValueChange?.(!props.value),
    }),
}));

const mounts: { root: Root; node: HTMLElement }[] = [];
function mount(choice: string | undefined) {
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  act(() => {
    root.render(createElement(PetSettings, { choice, botId: "bot" }));
  });
  mounts.push({ root, node });
  return node;
}
const PET = petChoiceId(OFFERED_PETS[0].slug);
const byId = (node: HTMLElement, id: string) =>
  node.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const isDisabled = (element: HTMLElement | null) =>
  element?.getAttribute("aria-disabled") === "true" || element?.hasAttribute("disabled") === true;
const setPrefs = (patch: Partial<ReturnType<typeof usePetPrefsStore.getState>>) =>
  act(() => {
    usePetPrefsStore.setState(patch);
  });
const press = (element: HTMLElement | null) =>
  act(() => {
    element!.click();
  });

beforeAll(async () => {
  await i18n.changeLanguage("en");
  await usePetPrefsStore.persist.rehydrate();
});
beforeEach(() => {
  usePetPrefsStore.setState({ floating: false, pinned: {}, roam: false, scale: 1 });
});
afterEach(() => {
  for (const { root, node } of mounts.splice(0)) {
    act(() => root.unmount());
    node.remove();
  }
  Object.assign(window, { ambleDesktop: undefined });
});

test("a bot without an animated pet has no pet settings", () => {
  expect(byId(mount(undefined), "song-pet-settings")).toBeNull();
  expect(byId(mount("creature-fox"), "song-pet-settings")).toBeNull();
  expect(byId(mount(petChoiceId("not-on-the-list")), "song-pet-settings")).toBeNull();
});

test("showing the pet reveals wandering and size, and each control changes its preference", () => {
  const node = mount(PET);
  expect(byId(node, "song-pet-floating")).not.toBeNull();
  expect(byId(node, "song-pet-roam")).toBeNull();
  press(byId(node, "song-pet-floating"));
  expect(usePetPrefsStore.getState().floating).toBe(true);
  expect(byId(node, "song-pet-roam")).not.toBeNull();
  press(byId(node, "song-pet-roam"));
  expect(usePetPrefsStore.getState().roam).toBe(true);
  press(byId(node, "song-pet-larger"));
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(1.1);
  expect(byId(node, "song-pet-size")?.textContent).toBe("110%");
  press(byId(node, "song-pet-smaller"));
  press(byId(node, "song-pet-smaller"));
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(0.9);
});

test("the size stepper stops at its limits", () => {
  usePetPrefsStore.setState({ floating: true, scale: 2.5 });
  const node = mount(PET);
  expect(isDisabled(byId(node, "song-pet-larger"))).toBe(true);
  expect(isDisabled(byId(node, "song-pet-smaller"))).toBe(false);
  setPrefs({ scale: 0.5 });
  expect(isDisabled(byId(node, "song-pet-smaller"))).toBe(true);
  expect(isDisabled(byId(node, "song-pet-larger"))).toBe(false);
});

test("the desktop switch appears only in the desktop app", () => {
  usePetPrefsStore.setState({ floating: true });
  expect(byId(mount(PET), "song-pet-popped")).toBeNull();
  Object.assign(window, {
    ambleDesktop: {
      petOverlay: {
        isOverlayWindow: false,
        open: vi.fn(),
        sendState: vi.fn(),
      },
    },
  });
  const node = mount(PET);
  expect(byId(node, "song-pet-popped")).not.toBeNull();
  press(byId(node, "song-pet-popped"));
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(true);
  // The desktop pin does not depend on the in-window pet being shown.
  setPrefs({ floating: false });
  expect(byId(node, "song-pet-popped")).not.toBeNull();
});
