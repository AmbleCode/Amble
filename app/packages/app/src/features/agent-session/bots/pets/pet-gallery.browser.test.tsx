import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { customChoiceId } from "./custom-pets";
import { OFFERED_PETS, petChoiceId } from "./petdex";
import { PetGallery } from "./pet-gallery";

const fake = vi.hoisted(() => ({
  close: vi.fn(),
  prepared: { ok: true } as { ok: boolean; problem?: string; file?: File },
  imported: { ok: true, id: "mine-1" } as { ok: boolean; id?: string; problem?: string },
  upload: vi.fn(async () => undefined),
  stored: [] as Array<{ id: string }>,
}));
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name)),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("@/components/ui/dropdown-menu", () => ({ useDropdownMenuClose: () => fake.close }));
vi.mock("./animated-pet", () => ({ AnimatedPet: () => <span /> }));
vi.mock("./pet-pack-image", () => ({
  prepareSheetFile: async (file: File) => ({ ...fake.prepared, file }),
  packSheetFile: async () => ({ ok: false, problem: "unreadable" }),
}));
vi.mock("./custom-pets-store", () => {
  const state = () => ({
    pets: fake.stored,
    importSheet: async () => fake.imported,
  });
  const select = (selector: (value: ReturnType<typeof state>) => unknown) => selector(state());
  return { useCustomPetsStore: Object.assign(select, { getState: state }) };
});
vi.mock("./host-pets", () => ({
  useHostPetsStore: { getState: () => ({ upload: fake.upload }) },
}));
vi.mock("./use-pet", () => ({
  useCustomPets: () => [],
  usePet: () => null,
  removeImportedPet: vi.fn(),
}));

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  fake.close.mockReset();
  fake.upload.mockReset();
  fake.prepared = { ok: true };
  fake.imported = { ok: true, id: "mine-1" };
  fake.stored = [{ id: "mine-1" }];
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(onChoose: (choice: string) => void, choice?: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(420, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <PetGallery choice={choice} onChoose={onChoose} />
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

async function pick(file: File) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="song-pet-import-input"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

test("the gallery lists pets a page at a time, searches, and saves a choice", async () => {
  expect(OFFERED_PETS.length).toBeGreaterThan(18);
  const onChoose = vi.fn();
  await mount(onChoose);
  const tiles = () => document.querySelectorAll('[data-testid^="song-pet-"][role="button"]');
  const first = OFFERED_PETS[0]!;
  await expect.element(page.getByTestId(`song-pet-${first.slug}`)).toBeVisible();
  const before = tiles().length;
  await page.getByTestId("song-pet-more").click();
  await vi.waitFor(() => expect(tiles().length).toBeGreaterThan(before));

  await page.getByPlaceholder("Search pets").fill("no pet is called this");
  await expect.element(page.getByText("No pets match.")).toBeVisible();
  await page.getByPlaceholder("Search pets").fill(first.displayName);
  await page.getByTestId(`song-pet-${first.slug}`).click();
  expect(onChoose).toHaveBeenCalledWith(petChoiceId(first.slug));
  expect(fake.close).toHaveBeenCalled();
});

test("importing a sheet that is not a pet sheet says why and chooses nothing", async () => {
  const onChoose = vi.fn();
  await mount(onChoose);
  fake.prepared = { ok: false, problem: "grid" };
  await pick(new File(["x"], "drawing.png", { type: "image/png" }));
  await expect
    .element(page.getByTestId("song-pet-import-problem"))
    .toHaveTextContent(/not laid out as a pet sheet/);
  expect(onChoose).not.toHaveBeenCalled();
  expect(fake.upload).not.toHaveBeenCalled();
});

test("importing a sheet this device cannot keep says why and chooses nothing", async () => {
  const onChoose = vi.fn();
  await mount(onChoose);
  fake.imported = { ok: false, problem: "limit" };
  await pick(new File(["x"], "cat.webp", { type: "image/webp" }));
  await expect
    .element(page.getByTestId("song-pet-import-problem"))
    .toHaveTextContent(/as many pets as this device keeps/);
  expect(onChoose).not.toHaveBeenCalled();
});

test("an imported pet is chosen and copied to the person's computers", async () => {
  const onChoose = vi.fn();
  await mount(onChoose);
  await pick(new File(["x"], "cat.webp", { type: "image/webp" }));
  await vi.waitFor(() => expect(onChoose).toHaveBeenCalledWith(customChoiceId("mine-1")));
  expect(fake.upload).toHaveBeenCalledTimes(1);
  expect(fake.close).toHaveBeenCalled();
  expect(page.getByTestId("song-pet-import-problem").query()).toBeNull();
});
