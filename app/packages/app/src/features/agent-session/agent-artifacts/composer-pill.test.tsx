/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import React from "react";
import type { UploadedFileAttachment, WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { act, cleanup, fireEvent, renderHook, screen } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachmentMetadata } from "@/attachments/types";
import { useDraftStore } from "@/stores/draft-store";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { useSessionStore, type WorkspaceDescriptor, type Agent } from "@/stores/session-store";
import { seedSessionWorkspaces } from "@/test/seed-session";
import { createUserMessage, type StreamItem } from "@/types/stream";
import { AgentArtifactsPill, useAgentArtifactsAvailable } from "./composer-pill";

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
vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({ source }: { source: { metadata?: { id?: string } } | null }) =>
    source ? <div data-testid="lightbox">{source.metadata?.id ?? ""}</div> : null,
}));
vi.mock("./upload-viewer", () => ({
  AgentArtifactUploadSheet: ({
    artifact,
    onClose,
  }: {
    artifact: { label: string };
    onClose: () => void;
  }) => (
    <div data-testid="upload-sheet">
      <span>{artifact.label}</span>
      <button type="button" onClick={onClose}>
        close-upload
      </button>
    </div>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    onClose,
    header,
    children,
  }: {
    visible: boolean;
    onClose: () => void;
    header: { title: string };
    children: ReactNode;
  }) =>
    visible ? (
      <div data-testid="artifacts-sheet">
        <h2>{header.title}</h2>
        <button type="button" data-testid="artifacts-sheet-close" onClick={onClose}>
          close
        </button>
        {children}
      </div>
    ) : null,
}));

const SERVER_ID = "artifacts-pill";
const WORKSPACE_ID = "workspace";
const AGENT_ID = "agent";
const DRAFT_KEY = buildDraftStoreKey({ serverId: SERVER_ID, agentId: AGENT_ID });

const metadata: AttachmentMetadata = {
  id: "shot-1",
  mimeType: "image/png",
  storageType: "desktop-file",
  storageKey: "/tmp/app-screenshot.png",
  fileName: "app-screenshot.png",
  byteSize: 1024,
  createdAt: 1_700_000_000_000,
};

const uploadedFile: UploadedFileAttachment = {
  type: "uploaded_file",
  id: "doc-1",
  fileName: "notes.pdf",
  mimeType: "application/pdf",
  size: 2048,
  path: "/home/user/.paseo/uploads/doc-1/notes.pdf",
};

const uploadedRecording: UploadedFileAttachment = {
  type: "uploaded_file",
  id: "rec-1",
  fileName: "clip.mp4",
  mimeType: "video/mp4",
  size: 4096,
  path: "/home/user/.paseo/uploads/rec-1/clip.mp4",
};

function agent(id = AGENT_ID): Agent {
  return {
    id,
    serverId: SERVER_ID,
    provider: "codex",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastActivityAt: new Date(0),
    lastUserMessageAt: null,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: null,
    cwd: "/repo",
    workspaceId: WORKSPACE_ID,
    model: null,
    parentAgentId: null,
    labels: {},
  };
}

function baseWorkspace(): WorkspaceDescriptor {
  return {
    id: WORKSPACE_ID,
    projectId: "project",
    projectDisplayName: "Project",
    projectRootPath: "/repo",
    workspaceDirectory: "/repo",
    projectKind: "git",
    workspaceKind: "local_checkout",
    name: "main",
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

function script(patch: Partial<WorkspaceScriptPayload>): WorkspaceScriptPayload {
  return {
    scriptName: "script",
    hostname: "localhost",
    port: null,
    ...patch,
  } as WorkspaceScriptPayload;
}

function setStreamTail(items: StreamItem[]): void {
  useSessionStore
    .getState()
    .setAgentStreamTail(SERVER_ID, (streams) => new Map(streams).set(AGENT_ID, items));
}

function setStreamHead(items: StreamItem[]): void {
  useSessionStore
    .getState()
    .setAgentStreamHead(SERVER_ID, (streams) => new Map(streams).set(AGENT_ID, items));
}

function messageWithImage(): StreamItem {
  return createUserMessage({
    id: "m1",
    text: "",
    timestamp: new Date(0),
    images: [metadata],
  });
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
  seedSessionWorkspaces(SERVER_ID, new Map([[WORKSPACE_ID, baseWorkspace()]]));
});

afterEach(() => {
  cleanup();
  useDraftStore.getState().clearDraftInput({ draftKey: DRAFT_KEY });
  useSessionStore.getState().clearSession(SERVER_ID);
});

describe("useAgentArtifactsAvailable", () => {
  it("is false when the draft and the chat hold nothing linked", () => {
    const { result } = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    expect(result.current).toBe(false);
  });

  it("ignores workspace scripts and diffs", () => {
    const { result } = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    act(() =>
      seedSessionWorkspaces(
        SERVER_ID,
        new Map([
          [
            WORKSPACE_ID,
            {
              ...baseWorkspace(),
              diffStat: { additions: 2, deletions: 1 },
              scripts: [script({ scriptName: "test:unit", terminalId: "term-1" })],
            },
          ],
        ]),
      ),
    );
    expect(result.current).toBe(false);
  });

  it("stays false for draft attachments that were not sent", () => {
    const { result } = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    act(() =>
      useDraftStore.getState().saveDraftInput({
        draftKey: DRAFT_KEY,
        draft: { text: "", attachments: [{ kind: "image", metadata }] },
      }),
    );
    expect(result.current).toBe(false);
    act(() =>
      useDraftStore.getState().saveDraftInput({
        draftKey: DRAFT_KEY,
        draft: { text: "", attachments: [{ kind: "file", attachment: uploadedFile }] },
      }),
    );
    expect(result.current).toBe(false);
  });

  it("is true when a sent message carries an image", () => {
    const { result } = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    act(() => setStreamTail([messageWithImage()]));
    expect(result.current).toBe(true);
  });

  it("is true when the live head carries an uploaded recording", () => {
    const { result } = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    act(() =>
      setStreamHead([
        createUserMessage({
          id: "m1",
          text: "",
          timestamp: new Date(0),
          attachments: [uploadedRecording],
        }),
      ]),
    );
    expect(result.current).toBe(true);
  });
});

describe("AgentArtifactsPill", () => {
  it("lists a Copilot chat image from the live stream and restored Windows history once", () => {
    const reply: StreamItem = {
      kind: "assistant_message",
      id: "image-reply",
      timestamp: new Date(0),
      text: String.raw`Here's the copyable PNG:

![Agent performance](C:\repo\agent_performance.png)`,
    };
    act(() => {
      useSessionStore
        .getState()
        .setAgents(
          SERVER_ID,
          new Map([[AGENT_ID, { ...agent(), provider: "copilot", cwd: "C:\\repo" }]]),
        );
    });
    const availability = renderHook(() => useAgentArtifactsAvailable(SERVER_ID, AGENT_ID));
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    expect(availability.result.current).toBe(false);
    act(() => setStreamHead([reply]));
    expect(availability.result.current).toBe(true);
    fireEvent.click(screen.getByTestId("composer-artifacts-pill"));
    expect(screen.getByRole("heading", { name: "Artifacts" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open artifacts" })).toBeTruthy();
    const imageName = "Open Created by agent agent_performance.png";
    fireEvent.click(screen.getByRole("button", { name: imageName }));
    expect(screen.getByTestId("upload-sheet").textContent).toContain("agent_performance.png");
    fireEvent.click(screen.getByRole("button", { name: "close-upload" }));

    act(() => setStreamTail([{ ...reply }]));
    expect(screen.getAllByRole("button", { name: imageName })).toHaveLength(1);
    act(() => setStreamHead([]));
    expect(availability.result.current).toBe(true);
    expect(screen.getAllByRole("button", { name: imageName })).toHaveLength(1);
  });

  it("discovers generated documents after hydration and clears the selected file when changing agents", () => {
    const { rerender } = render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    act(() => {
      useSessionStore.getState().setAgents(
        SERVER_ID,
        new Map([
          [AGENT_ID, agent()],
          ["other", agent("other")],
        ]),
      );
      setStreamTail([
        {
          kind: "assistant_message",
          id: "reply",
          timestamp: new Date(0),
          text: "[report](output/report.docx)",
        },
      ]);
    });
    fireEvent.click(screen.getByTestId("composer-artifacts-pill"));
    expect(screen.getByText("Created by agent").textContent).toBe("Created by agent");
    fireEvent.click(screen.getByRole("button", { name: "Open Created by agent report.docx" }));
    expect(screen.getByTestId("upload-sheet").textContent).toContain("report.docx");
    const streams = new Map(useSessionStore.getState().sessions[SERVER_ID].agentStreamTail).set(
      "other",
      [
        {
          kind: "assistant_message",
          id: "other-reply",
          timestamp: new Date(0),
          text: "[image](output/chart.png)",
        },
      ] satisfies StreamItem[],
    );
    act(() => useSessionStore.getState().setAgentStreamTail(SERVER_ID, streams));
    rerender(<AgentArtifactsPill serverId={SERVER_ID} agentId="other" />);
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
    // A name renders as stem plus extension, so match the list's text rather than one node.
    expect(screen.getByTestId("agent-artifacts").textContent).not.toContain("report.docx");
    expect(
      screen.getByRole("button", { name: "Open Created by agent chart.png" }).textContent,
    ).toContain("chart.png");
  });

  it("renders nothing when the conversation linked no artifacts", () => {
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    expect(screen.queryByTestId("composer-artifacts-pill")).toBeNull();
  });

  it("renders nothing for workspace scripts and diffs alone", () => {
    act(() =>
      seedSessionWorkspaces(
        SERVER_ID,
        new Map([
          [
            WORKSPACE_ID,
            {
              ...baseWorkspace(),
              diffStat: { additions: 1, deletions: 0 },
              scripts: [script({ scriptName: "dev", terminalId: "t1" })],
            },
          ],
        ]),
      ),
    );
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    expect(screen.queryByTestId("composer-artifacts-pill")).toBeNull();
  });

  it("appears for a chat image and opens the artifacts view in the shared adaptive sheet", () => {
    act(() => setStreamTail([messageWithImage()]));
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    expect(screen.queryByTestId("agent-artifacts")).toBeNull();
    fireEvent.click(screen.getByTestId("composer-artifacts-pill"));
    expect(screen.getByTestId("agent-artifacts")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Screenshots app-screenshot.png" }));
    expect(screen.getByTestId("lightbox").textContent).toBe("shot-1");
  });

  it("opens a linked file in the upload viewer", () => {
    act(() =>
      setStreamTail([
        createUserMessage({
          id: "m1",
          text: "",
          timestamp: new Date(0),
          attachments: [uploadedFile],
        }),
      ]),
    );
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    fireEvent.click(screen.getByTestId("composer-artifacts-pill"));
    expect(screen.getByTestId("agent-artifact-file-doc-1").textContent).toContain("notes.pdf");
    fireEvent.click(screen.getByRole("button", { name: "Open Files notes.pdf" }));
    expect(screen.getByTestId("upload-sheet").textContent).toContain("notes.pdf");
  });

  it("closes the artifacts view when the sheet requests close", () => {
    act(() => setStreamTail([messageWithImage()]));
    render(<AgentArtifactsPill serverId={SERVER_ID} agentId={AGENT_ID} />);
    fireEvent.click(screen.getByTestId("composer-artifacts-pill"));
    expect(screen.getByTestId("agent-artifacts")).toBeTruthy();
    fireEvent.click(screen.getByTestId("artifacts-sheet-close"));
    expect(screen.queryByTestId("agent-artifacts")).toBeNull();
    expect(screen.queryByTestId("artifacts-sheet")).toBeNull();
  });
});
