import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { useBrowserStore } from "@/desktop/browser/store";
import { useBrowserOnThisDevice } from "./device-browser";

test("a saved tab is this device's only when this device has it", async () => {
  let seen: { browserId: string } | undefined;
  const saved = { browserId: "tab-on-main-pc" };
  function Probe() {
    seen = useBrowserOnThisDevice(saved);
    return null;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<Probe />));
  expect(seen).toBeUndefined();
  await act(async () =>
    useBrowserStore.setState((state) => ({
      browsersById: {
        ...state.browsersById,
        [saved.browserId]: { browserId: saved.browserId } as never,
      },
    })),
  );
  expect(seen).toBe(saved);
  await act(async () => root.unmount());
});
