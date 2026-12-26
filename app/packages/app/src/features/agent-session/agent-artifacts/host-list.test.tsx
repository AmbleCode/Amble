/** @vitest-environment jsdom */
import React from "react";
import type { ChatArtifact } from "@getpaseo/protocol/chat-artifacts";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSessionStore } from "@/stores/session-store";
import { hostArtifactSources } from "./host-list";
import { projectAgentArtifacts, type AgentArtifactItem } from "./projection";
import { AgentArtifactsView } from "./view";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
vi.mock("@/attachments/service", () => ({
  garbageCollectAttachments: async () => undefined,
  persistAttachmentFromDataUrl: async () => undefined,
  persistAttachmentFromFileUri: async () => undefined,
}));
vi.mock("@/components/attachment-lightbox", () => ({ AttachmentLightbox: () => null }));
vi.mock("./upload-viewer", () => ({ AgentArtifactUploadSheet: () => null }));
vi.mock("./use-upload-preview", () => ({ useUploadPreview: () => ({ status: "idle" }) }));
vi.mock("@/runtime/host-runtime", async (original) => ({
  ...(await original<object>()),
  useHostRuntimeIsConnected: () => true,
}));
const confirm = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));

const SERVER_ID = "host-list";

function artifact(overrides: Partial<ChatArtifact> & { label: string }): ChatArtifact {
  return {
    id: overrides.label,
    source: "agent",
    tier: "deliverable",
    path: `/repo/${overrides.label}`,
    mimeType: "application/octet-stream",
    size: 3,
    capturedAt: 1,
    availability: "original",
    ...overrides,
  };
}

const record = [
  artifact({ label: "report.pdf" }),
  artifact({ label: "app.ts", tier: "working" }),
  artifact({ label: "gone.pdf", availability: "copy", copyPath: "/home/uploads/x/gone.pdf" }),
  artifact({ label: "lost.zip", availability: "missing" }),
  artifact({
    label: "Screenshot.png",
    source: "image",
    path: "",
    availability: "copy",
    copyPath: "/home/uploads/y/Screenshot.png",
  }),
];

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  act(() => useSessionStore.getState().clearSession(SERVER_ID));
});

const rowOf = (item: AgentArtifactItem) => [item.kind, item.label, "path" in item ? item.path : ""];

describe("host artifact list", () => {
  it("opens originals in place and copies through the upload route", () => {
    const buckets = projectAgentArtifacts(hostArtifactSources(record, "/repo"));
    expect(buckets.map((bucket) => [bucket.kind, bucket.items.map(rowOf)])).toEqual([
      [
        "generated",
        [
          ["generated", "report.pdf", "report.pdf"],
          ["generated", "lost.zip", "lost.zip"],
          ["file", "gone.pdf", "/home/uploads/x/gone.pdf"],
        ],
      ],
      ["working", [["working", "app.ts", "app.ts"]]],
      ["screenshot", [["file", "Screenshot.png", "/home/uploads/y/Screenshot.png"]]],
    ]);
  });

  it("shows the host's record when the loaded conversation no longer carries it", async () => {
    // After a compaction, a switch or a reload the app holds only recent rows: here, none.
    const client = {
      listChatArtifacts: vi.fn(async () => ({ artifacts: record, cwd: "/repo", error: null })),
      deleteChatArtifacts: vi.fn(async () => ({
        artifacts: record.slice(1),
        cwd: "/repo",
        error: null,
      })),
    };
    act(() => {
      useSessionStore.getState().initializeSession(SERVER_ID, client as unknown as DaemonClient);
      useSessionStore.getState().updateSessionServerInfo(SERVER_ID, {
        serverId: SERVER_ID,
        hostname: null,
        version: null,
        features: { chatArtifacts: true, uploadDownload: true },
      });
    });
    render(<AgentArtifactsView serverId={SERVER_ID} agentId="agent" />);

    await screen.findByText("report.pdf");
    expect(screen.getByText("gone.pdf")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Delete report.pdf from artifacts"));
    await waitFor(() => expect(screen.queryByText("report.pdf")).toBeNull());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(client.deleteChatArtifacts).toHaveBeenCalledWith("agent", "report.pdf");
  });
});
