import { beforeEach, expect, it } from "vitest";
import { usePetPrefsStore } from "./pet-prefs-store";
import { togglePetVisibility } from "./pet-visibility";

beforeEach(() => usePetPrefsStore.setState({ floating: false }));

it("flips the floating pet and reports whether it is now shown", () => {
  expect(togglePetVisibility()).toBe(true);
  expect(usePetPrefsStore.getState().floating).toBe(true);
  expect(togglePetVisibility()).toBe(false);
  expect(usePetPrefsStore.getState().floating).toBe(false);
});
