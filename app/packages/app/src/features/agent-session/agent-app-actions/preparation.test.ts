import { expect, it } from "vitest";
import { shareAppPreparation, type ShareAppPreparationInput } from "./preparation";

const ready: ShareAppPreparationInput = {
  active: true,
  connected: true,
  appSharingAllowed: true,
  projectOnly: false,
  inFlight: false,
  open: false,
  mode: "viewer",
};

it("opens an app-only review and retains an already open app draft", () => {
  expect(shareAppPreparation(ready)).toBe("open");
  expect(shareAppPreparation({ ...ready, open: true })).toBe("already-open");
  expect(shareAppPreparation({ ...ready, mode: "developer" })).toBe("open");
});

it("refuses inactive, unavailable, busy, project-only and open Developer drafts", () => {
  for (const change of [
    { active: false },
    { connected: false },
    { appSharingAllowed: false },
    { projectOnly: true },
    { inFlight: true },
    { open: true, mode: "developer" as const },
  ])
    expect(shareAppPreparation({ ...ready, ...change })).toBe("unavailable");
});
