import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ComposerAttachment } from "@/attachments/types";
import { ComposerQueueTrack } from "./queue-track";

vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: (metadata: { id: string }) =>
    metadata.id === "missing"
      ? { status: "failed", url: null }
      : {
          status: "ready",
          url: "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==",
        },
}));

function image(id: string): ComposerAttachment {
  return {
    kind: "image",
    metadata: {
      id,
      mimeType: "image/gif",
      storageType: "web-indexeddb",
      storageKey: id,
      createdAt: 0,
    },
  };
}

async function withQueue(attachments: ComposerAttachment[], assert: (open: unknown) => unknown) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onOpenAttachment = vi.fn();
  try {
    await act(async () =>
      root.render(
        <ComposerQueueTrack
          serverId="server"
          agentId="agent"
          queuedMessages={[{ id: "queued", text: "Look at this", attachments }]}
          onEdit={vi.fn()}
          onEditShared={vi.fn()}
          onSendNow={vi.fn()}
          onMove={vi.fn()}
          onOpenAttachment={onOpenAttachment}
          editLabel="Edit"
          sendNowLabel="Send now"
          openImageLabel="Expand image"
        />,
      ),
    );
    await assert(onOpenAttachment);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
}

test("a queued message renders its image and opens it", async () => {
  const attachment = image("shot");
  await withQueue([attachment], async (onOpen) => {
    const frame = page.getByRole("button", { name: "Expand image" });
    await expect.element(frame).toBeVisible();
    expect(frame.element().querySelector("img")).not.toBeNull();
    expect(document.body.textContent).not.toContain("1 attachment");
    await act(async () => frame.click());
    expect(onOpen).toHaveBeenCalledWith(attachment);
  });
});

test("a queued image that cannot be read shows a placeholder, not a broken image", async () => {
  await withQueue([image("missing")], async () => {
    const frame = page.getByTestId("queued-message-image");
    await expect.element(frame).toBeVisible();
    expect(frame.element().querySelector("img")).toBeNull();
  });
});
