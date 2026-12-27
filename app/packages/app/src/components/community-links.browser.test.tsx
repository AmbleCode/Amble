import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommunityLinks } from "./community-links";
import { AMBLE_DONATION_URL } from "@/features/navigation/branding";
import { openExternalUrl } from "@/utils/open-external-url";

const electron = vi.hoisted(() => ({ value: false, store: false }));
vi.mock("@/features/host-presence/host-distribution", () => ({
  isMacAppStoreDesktop: () => electron.store,
}));

vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
// The branding barrel reaches logo.tsx, whose expo-asset native module is not
// registered under the Vitest browser runner.
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
vi.mock("@/constants/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/constants/platform")>();
  return { ...actual, getIsElectron: () => electron.value };
});

let cleanup: (() => void) | undefined;
beforeEach(() => {
  electron.value = false;
  electron.store = false;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  cleanup?.();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderLinks() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  act(() => root.render(<CommunityLinks />));
  return Array.from(container.querySelectorAll<HTMLElement>('[role="button"]'));
}

it("hides the donation action outside desktop and opens releases and Discord", () => {
  const buttons = renderLinks();
  expect(buttons.map((button) => button.textContent)).toEqual(["Releases", "Discord"]);
  act(() => buttons[0].click());
  expect(openExternalUrl).toHaveBeenLastCalledWith(
    "https://github.com/AmbleCode/amble-releases/releases",
  );
  act(() => buttons[1].click());
  expect(openExternalUrl).toHaveBeenLastCalledWith("https://discord.gg/2DvqFBDa2V");
});

it("offers the donation action on desktop builds", () => {
  electron.value = true;
  const buttons = renderLinks();
  expect(buttons.map((button) => button.textContent)).toEqual(["Donate", "Releases", "Discord"]);
  act(() => buttons[0].click());
  expect(openExternalUrl).toHaveBeenLastCalledWith(AMBLE_DONATION_URL);
});

it("store desktop retains community links without an external donation action", () => {
  electron.value = true;
  electron.store = true;
  const buttons = renderLinks();
  expect(buttons.map((button) => button.textContent)).toEqual(["Releases", "Discord"]);
  expect(openExternalUrl).not.toHaveBeenCalled();
});
