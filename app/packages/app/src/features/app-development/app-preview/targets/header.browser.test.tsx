import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { SheetHeaderView } from "@/components/adaptive-modal-sheet";
import { pickerHeader } from "./header";

function closeHeader() {}

test("the preview picker subtitle uses themed secondary text", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    flushSync(() => root.render(<SheetHeaderView header={pickerHeader} onClose={closeHeader} />));
    const subtitle = page.getByText("Choose a development preview or test and share a built app", {
      exact: true,
    });
    await expect.element(subtitle).toBeVisible();
    // The shared native-style browser adapter supplies these semantic theme values.
    expect(getComputedStyle(subtitle.element()).color).toBe("rgb(102, 102, 102)");
    expect(getComputedStyle(subtitle.element()).fontSize).toBe("14px");
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});
