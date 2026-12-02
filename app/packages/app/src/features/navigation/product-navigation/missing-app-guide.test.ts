import { expect, test, vi } from "vitest";
import { presentMissingAppGuide } from "./missing-app-guide";

test("native guidance keeps the setup steps visible until the person chooses an action", () => {
  const alert = vi.fn();
  const showToast = vi.fn();
  const openSetup = vi.fn();
  presentMissingAppGuide({ native: true, alert, showToast, openSetup });

  expect(showToast).not.toHaveBeenCalled();
  expect(openSetup).not.toHaveBeenCalled();
  const [title, description, buttons] = alert.mock.lastCall ?? [];
  expect(title).toBe("No app connected");
  expect(description).toContain("Create or add an app");
  expect(description).toContain("Detect preview");
  expect(description).toContain("Save");
  expect(buttons.map((button: { text: string }) => button.text)).toEqual([
    "Later",
    "Open app tools",
  ]);
  buttons[1].onPress();
  expect(openSetup).toHaveBeenCalledOnce();
});

test("compact web guidance remains visible while opening the same setup tools", () => {
  const alert = vi.fn();
  const showToast = vi.fn();
  const openSetup = vi.fn();
  presentMissingAppGuide({ native: false, alert, showToast, openSetup });

  expect(alert).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith(expect.stringContaining("App start scripts"), {
    variant: "info",
    durationMs: null,
  });
  expect(openSetup).toHaveBeenCalledOnce();
});
