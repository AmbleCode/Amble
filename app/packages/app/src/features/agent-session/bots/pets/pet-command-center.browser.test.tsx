import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { CommandCenterProvider, useCommandCenterContributions } from "@/command-center/provider";
import type { CommandCenterContribution } from "@/command-center/contributions";
import { i18n } from "@/i18n/i18next";
import { PetCommandCenter } from "./pet-command-center";
import { usePetPrefsStore } from "./pet-prefs-store";
import { OFFERED_PETS, petChoiceId } from "./petdex";

const mounts: { root: Root; host: HTMLElement }[] = [];
let seen: readonly CommandCenterContribution[] = [];

function Probe() {
  seen = useCommandCenterContributions().contributions;
  return null;
}
function mount(element: ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(CommandCenterProvider, null, element, createElement(Probe))));
  mounts.push({ root, host });
  return root;
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  seen = [];
  usePetPrefsStore.setState({ floating: false });
});
afterEach(() => {
  for (const { root, host } of mounts.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});

const pets = () => seen.filter((item) => item.group === "pets");
const find = (id: string) => seen.find((item) => item.id.endsWith(id));

test("nothing is registered until a bot is selected", () => {
  mount(createElement(PetCommandCenter, { dot: undefined, setMascot: vi.fn() }));
  expect(seen).toHaveLength(0);
});

test("every offered pet, a built-in choice and a show/hide action are searchable", () => {
  mount(createElement(PetCommandCenter, { dot: { id: "bot-1" }, setMascot: vi.fn() }));
  expect(pets()).toHaveLength(OFFERED_PETS.length + 1);
  expect(find("pets-toggle")?.presentation).toMatchObject({ kind: "action", title: "Show pet" });
  const first = OFFERED_PETS[0];
  const item = find(petChoiceId(first.slug))!;
  expect(item.keywords).toEqual(expect.arrayContaining([first.displayName, first.creator, "pet"]));
  expect(item.presentation).toMatchObject({ kind: "choice", path: ["Pet", first.displayName] });
  expect(item.visibility).toBe("query");
});

test("choosing a pet adopts it for the selected bot and turns the floating pet on", () => {
  const setMascot = vi.fn();
  mount(createElement(PetCommandCenter, { dot: { id: "bot-1" }, setMascot }));
  const pet = OFFERED_PETS[3];
  act(() => {
    void find(petChoiceId(pet.slug))!.run!();
  });
  expect(setMascot).toHaveBeenCalledWith("bot-1", petChoiceId(pet.slug));
  expect(usePetPrefsStore.getState().floating).toBe(true);
});

test("the built-in choice clears the pet and the toggle reflects and flips the floating pet", () => {
  const setMascot = vi.fn();
  const root = mount(
    createElement(PetCommandCenter, {
      dot: { id: "bot-1", mascot: petChoiceId(OFFERED_PETS[0].slug) },
      setMascot,
    }),
  );
  expect(find(petChoiceId(OFFERED_PETS[0].slug))?.presentation).toMatchObject({ selected: true });
  expect(find("pets-builtin")?.presentation).toMatchObject({ selected: false });
  act(() => {
    void find("pets-builtin")!.run!();
  });
  expect(setMascot).toHaveBeenCalledWith("bot-1", undefined);
  act(() => {
    void find("pets-toggle")!.run!();
  });
  expect(usePetPrefsStore.getState().floating).toBe(true);
  expect(find("pets-toggle")?.presentation).toMatchObject({ title: "Hide pet" });
  expect(root).toBeDefined();
});
