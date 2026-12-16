import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DictationOverlay } from "./dictation-controls";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("lucide-react-native", async () => {
  const icons = await import("lucide-react");
  return icons;
});

const onCancel = vi.fn();
const noop = () => undefined;

test("Cancel stays available while a transcription is running", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <DictationOverlay
        volume={0}
        duration={5}
        isRecording={false}
        isProcessing
        status="uploading"
        onCancel={onCancel}
        onAccept={noop}
        onAcceptAndSend={noop}
      />,
    ),
  );
  try {
    await page.getByRole("button", { name: "message.dictation.cancel" }).click();
    expect(onCancel).toHaveBeenCalledOnce();
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});
