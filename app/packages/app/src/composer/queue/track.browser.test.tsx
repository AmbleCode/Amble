import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { AttachmentMetadata } from "@/attachments/types";
import { useQueuedImages } from "@/features/queueing/host-queue/previews";
import { i18n } from "@/i18n/i18next";
import { ComposerQueueTrack } from "./track";

// Long enough to exceed two lines, so the message can be expanded.
const LONG_TEXT = "Read the whole queued message before it is sent. ".repeat(14);

const mocks = vi.hoisted(() => ({
  permissions: ["workspace.write"] as string[],
  withdraw: vi.fn(),
  text: "",
  second: null as string | null,
  features: {} as Record<string, boolean>,
}));

vi.mock("@/agent-queue", () => {
  const model = { withdraw: mocks.withdraw, move: vi.fn(), promote: vi.fn(), retry: vi.fn() };
  return {
    useAgentQueue: () => ({
      model,
      queue: {
        status: "ready",
        held: false,
        busy: new Set<string>(),
        items: [
          { id: "queued", text: mocks.text, sender: { kind: "user" }, state: "queued" },
          ...(mocks.second === null
            ? []
            : [{ id: "second", text: mocks.second, sender: { kind: "user" }, state: "queued" }]),
        ],
      },
    }),
  };
});
vi.mock("@/stores/session-store", () => {
  const state = () => ({
    sessions: {
      server: {
        serverInfo: { permissions: mocks.permissions, features: mocks.features },
        agents: new Map(),
        agentDetails: new Map(),
        observedDeliveredQueueIds: new Map(),
      },
    },
  });
  return {
    useSessionStore: Object.assign(
      (select: (value: ReturnType<typeof state>) => unknown) => select(state()),
      { getState: state },
    ),
  };
});
vi.mock("@/features/agent-session/bots/sender-name", () => ({
  botSenderName: () => null,
  useBotsData: () => null,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: (metadata: { id: string }) =>
    metadata.id === "missing"
      ? { status: "failed", url: null }
      : {
          status: "ready",
          url: "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==",
        },
}));
vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({ source, onClose }: { source: unknown; onClose: () => void }) =>
    source ? (
      <button type="button" onClick={onClose}>
        Close image
      </button>
    ) : null,
}));

function image(id: string): AttachmentMetadata {
  return { id, mimeType: "image/gif", storageType: "web-indexeddb", storageKey: id, createdAt: 0 };
}

async function withQueue(
  options: {
    imageId: string;
    permissions?: string[];
    second?: string;
    features?: Record<string, boolean>;
  },
  assert: () => Promise<void>,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The controls are found by their English names.
  await i18n.changeLanguage("en");
  mocks.permissions = options.permissions ?? ["workspace.write"];
  mocks.text = LONG_TEXT;
  mocks.second = options.second ?? null;
  mocks.features = options.features ?? {};
  mocks.withdraw.mockClear();
  useQueuedImages.setState({ images: new Map([["queued", [image(options.imageId)]]]) });
  const container = document.createElement("div");
  container.style.width = "390px";
  document.body.append(container);
  const root = createRoot(container);
  const ignore = vi.fn();
  try {
    await act(async () =>
      root.render(
        <ComposerQueueTrack
          serverId="server"
          agentId="agent"
          sendBehavior="queue"
          providerLabel={String}
          onRestore={ignore}
          onAlreadySending={ignore}
          onError={ignore}
        />,
      ),
    );
    await assert();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useQueuedImages.setState({ images: new Map() });
    vi.unstubAllGlobals();
  }
}

test("a queued image opens by click and keyboard without expanding the message", async () => {
  await withQueue({ imageId: "shot" }, async () => {
    const thumbnail = page.getByRole("button", { name: "Open image", exact: true });
    await expect.element(thumbnail).toBeVisible();
    expect(thumbnail.element().querySelector("img")).not.toBeNull();
    const expanded = page.getByTestId("queued-message-expanded");
    const close = page.getByRole("button", { name: "Close image" });

    await thumbnail.click();
    await expect.element(close).toBeInTheDocument();
    await close.click();
    await expect.element(close).not.toBeInTheDocument();

    (thumbnail.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(close).toBeInTheDocument();
    await expect.element(expanded).not.toBeInTheDocument();
  });
});

test("a queued image that cannot be read shows a placeholder, not a broken image", async () => {
  await withQueue({ imageId: "missing" }, async () => {
    const thumbnail = page.getByRole("button", { name: "Open image", exact: true });
    await expect.element(thumbnail).toBeVisible();
    expect(thumbnail.element().querySelector("img")).toBeNull();
  });
});

test("restricted access shows the queued message with no control that changes it", async () => {
  await withQueue({ imageId: "shot", permissions: ["app.view"] }, async () => {
    await expect.element(page.getByTestId("queued-message-preview")).toBeVisible();
    for (const name of [
      "Edit queued message",
      "Send queued message now",
      "Cancel queued message",
    ]) {
      expect(page.getByRole("button", { name }).elements()).toHaveLength(0);
    }
    expect(mocks.withdraw).not.toHaveBeenCalled();
  });
});

test("write access offers the queued message's controls", async () => {
  await withQueue({ imageId: "shot" }, async () => {
    await page.getByRole("button", { name: "Cancel queued message" }).click();
    expect(mocks.withdraw).toHaveBeenCalledWith("queued", { optimistic: true });
  });
});

test("reorderable queued rows show their drag handles without hovering", async () => {
  await withQueue(
    { imageId: "shot", second: "Second queued", features: { agentQueueReorder: true } },
    async () => {
      const handles = page.getByTestId("queue-reorder-handle").elements();
      expect(handles).toHaveLength(2);
      for (const handle of handles) {
        const element = handle as HTMLElement;
        expect(getComputedStyle(element).opacity).toBe("1");
        expect(element.getBoundingClientRect().width).toBeGreaterThan(0);
      }
    },
  );
});

test("the queue list scrolls without showing a scrollbar", async () => {
  await withQueue({ imageId: "shot", second: "Second queued" }, async () => {
    const list = page.getByRole("list").element() as HTMLElement;
    let scroller: HTMLElement | null = list;
    while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    expect(scroller).not.toBeNull();
    expect(getComputedStyle(scroller!).scrollbarWidth).toBe("none");
  });
});
