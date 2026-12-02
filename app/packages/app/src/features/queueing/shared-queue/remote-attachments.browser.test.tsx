/* oxlint-disable react-perf/jsx-no-new-object-as-prop -- fixed one-shot browser fixtures */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { RemoteQueueAttachments } from "./remote-attachments";

const mocks = vi.hoisted(() => ({ startDownload: vi.fn() }));
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLZjAAAAABJRU5ErkJggg==";
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => [{ serverId: "host" }] }));
vi.mock("@/stores/download-store", () => ({
  useDownloadStore: (selector: (value: unknown) => unknown) =>
    selector({ startDownload: mocks.startDownload }),
}));
vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({ source }: { source: { uri: string } | null }) =>
    source ? <div data-testid="queue-lightbox">{source.uri}</div> : null,
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: () => ({
      container: {},
      frame: { width: 48, height: 48 },
      link: {},
      label: {},
      thumbnail: { width: 48, height: 48 },
      placeholder: { width: 48, height: 48 },
    }),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

test("offline host-staged queued images render inline and open the existing lightbox; files still download", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const entry: SharedQueueEntry = {
    sourceId: "phone",
    sourceLabel: "Phone",
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    id: "queued-1",
    text: "review",
    attachmentCount: 3,
    order: 1,
    online: false,
    staged: true,
    attachmentLabels: [
      { kind: "image", label: "Image 1", imageIndex: 0 },
      { kind: "image", label: "Image 2", imageIndex: 1 },
      { kind: "file", label: "notes.txt" },
    ],
  };
  const client = {
    getLastServerInfoMessage: () => ({ features: { sharedPendingQueueFileTokens: true } }),
    getSharedQueueImage: vi.fn().mockResolvedValue({ image: { data: PNG, mimeType: "image/png" } }),
    getSharedQueueFileToken: vi.fn().mockResolvedValue({
      file: {
        token: "one-time-token",
        fileName: "notes.txt",
        mimeType: "text/plain",
        size: 7,
      },
    }),
  } as unknown as DaemonClient;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RemoteQueueAttachments entry={entry} client={client} serverId="host" />),
    );
    await expect.element(page.getByRole("button", { name: "Expand Image 1" })).toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Expand Image 2" })).toBeInTheDocument();
    await expect.element(page.getByText("View Image 1")).not.toBeInTheDocument();
    expect(client.getSharedQueueImage).toHaveBeenNthCalledWith(1, {
      sourceId: "phone",
      agentId: "agent",
      itemId: "queued-1",
      imageIndex: 0,
    });
    expect(client.getSharedQueueImage).toHaveBeenNthCalledWith(2, {
      sourceId: "phone",
      agentId: "agent",
      itemId: "queued-1",
      imageIndex: 1,
    });
    await act(async () => {
      await page.getByRole("button", { name: "Download notes.txt" }).click();
    });
    expect(mocks.startDownload).toHaveBeenCalledOnce();
    const input = mocks.startDownload.mock.calls[0][0];
    expect(input.path).not.toContain("\\");
    expect(input.path).not.toContain("/uploads/");
    expect(await input.requestFileDownloadToken()).toMatchObject({
      token: "one-time-token",
      fileName: "notes.txt",
    });
    expect(client.getSharedQueueFileToken).toHaveBeenCalledWith({
      sourceId: "phone",
      agentId: "agent",
      itemId: "queued-1",
      attachmentIndex: 0,
    });
    await act(async () => {
      await page.getByRole("button", { name: "Expand Image 1" }).click();
    });
    await expect
      .element(page.getByTestId("queue-lightbox"))
      .toHaveTextContent(`data:image/png;base64,${PNG}`);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("missing host image leaves the queued row visible with a fixed retry action", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const entry: SharedQueueEntry = {
    sourceId: "offline-phone",
    sourceLabel: "Phone",
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    id: "queued-missing",
    text: "keep this text",
    attachmentCount: 1,
    order: 1,
    online: false,
    staged: true,
    attachmentLabels: [{ kind: "image", label: "Image 1", imageIndex: 0 }],
  };
  const client = {
    getSharedQueueImage: vi
      .fn()
      .mockResolvedValueOnce({ image: null })
      .mockResolvedValueOnce({ image: { data: PNG, mimeType: "image/png" } }),
    getLastServerInfoMessage: () => ({ features: {} }),
  } as unknown as DaemonClient;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RemoteQueueAttachments entry={entry} client={client} serverId="host" />),
    );
    await expect.element(page.getByRole("button", { name: "Retry Image 1" })).toBeInTheDocument();
    await page.getByRole("button", { name: "Retry Image 1" }).click();
    await expect.element(page.getByRole("button", { name: "Expand Image 1" })).toBeInTheDocument();
    expect(client.getSharedQueueImage).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
