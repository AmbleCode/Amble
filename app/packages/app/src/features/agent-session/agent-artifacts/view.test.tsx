/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachmentMetadata } from "@/attachments/types";
import { projectAgentArtifacts } from "./projection";
import { AgentArtifactsList } from "./view";

vi.mock("@/components/attachment-lightbox", () => ({
  AttachmentLightbox: ({
    source,
    onOpenInTab,
  }: {
    source: { metadata?: { id?: string }; uri?: string } | null;
    onOpenInTab?: () => void;
  }) =>
    source ? (
      <div data-testid="lightbox">
        {source.metadata?.id ?? source.uri ?? ""}
        {onOpenInTab ? (
          <button type="button" onClick={onOpenInTab}>
            Open screenshot in tab
          </button>
        ) : null}
      </div>
    ) : null,
}));
vi.mock("@/components/attachment-pill", () => ({
  AttachmentThumbnail: ({ metadata }: { metadata: { id: string } }) => (
    <div data-testid={`thumb-${metadata.id}`} />
  ),
}));
vi.mock("./upload-viewer", () => ({
  AgentArtifactUploadSheet: ({
    artifact,
    onClose,
    onOpenInTab,
  }: {
    artifact: { label: string };
    onClose: () => void;
    onOpenInTab?: () => void;
  }) => (
    <div data-testid="upload-sheet">
      <span>{artifact.label}</span>
      {onOpenInTab ? (
        <button type="button" onClick={onOpenInTab}>
          Open in tab
        </button>
      ) : null}
      <button type="button" onClick={onClose}>
        close-upload
      </button>
    </div>
  ),
}));

const SERVER_ID = "server";

const metadata: AttachmentMetadata = {
  id: "shot-1",
  mimeType: "image/png",
  storageType: "desktop-file",
  storageKey: "/tmp/app-screenshot.png",
  fileName: "app-screenshot.png",
  byteSize: 1024,
  createdAt: 1_700_000_000_000,
};

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("AgentArtifactsList", () => {
  it("opens workspace spreadsheets and uploaded PDFs directly in main tabs", () => {
    const openFile = vi.fn();
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        onOpenWorkspaceFile={openFile}
        buckets={projectAgentArtifacts({
          generated: [
            {
              id: "budget",
              path: "out/budget.xlsx",
              cwd: "/repo",
              tier: "deliverable",
              label: "budget.xlsx",
              mimeType: "application/octet-stream",
            },
          ],
          files: [
            {
              id: "uploaded",
              path: "/uploads/budget.xlsx",
              label: "shared.xlsx",
              mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            },
            {
              id: "pdf",
              path: "/uploads/notes.pdf",
              label: "notes.pdf",
              mimeType: "application/pdf",
            },
          ],
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Created by agent budget.xlsx" }));
    expect(openFile).toHaveBeenLastCalledWith({
      disposition: "main",
      location: {
        path: "out/budget.xlsx",
        artifact: {
          authority: "workspace",
          workspaceRoot: "/repo",
          fileName: "budget.xlsx",
          mimeType: "application/octet-stream",
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Open Files shared.xlsx" }));
    expect(openFile).toHaveBeenLastCalledWith({
      disposition: "main",
      location: {
        path: "/uploads/budget.xlsx",
        artifact: {
          authority: "upload",
          fileName: "shared.xlsx",
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      },
    });
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Files notes.pdf" }));
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
    expect(openFile).toHaveBeenCalledTimes(3);
    expect(openFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        location: expect.objectContaining({
          path: "/uploads/notes.pdf",
          artifact: expect.objectContaining({ authority: "upload" }),
        }),
      }),
    );
  });
  it.each(["photo.png", "notes.md", "recording.wav"])(
    "opens %s in its preview first, then the tab action",
    (label) => {
      const openFile = vi.fn();
      render(
        <AgentArtifactsList
          serverId={SERVER_ID}
          onOpenWorkspaceFile={openFile}
          buckets={projectAgentArtifacts({
            files: [
              {
                id: "file",
                path: `/uploads/${label}`,
                label,
                mimeType: "application/octet-stream",
              },
            ],
          })}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: `Open Files ${label}` }));
      expect(openFile).not.toHaveBeenCalled();
      expect(screen.getByTestId("upload-sheet")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Open in tab" }));
      expect(screen.queryByTestId("upload-sheet")).toBeNull();
      expect(openFile).toHaveBeenCalledOnce();
    },
  );
  it.each(["archive.zip", "report.docx", "book.epub", "slides.pptx", "draft.pages"])(
    "opens %s directly with its upload authority",
    (label) => {
      const openFile = vi.fn();
      render(
        <AgentArtifactsList
          serverId={SERVER_ID}
          onOpenWorkspaceFile={openFile}
          buckets={projectAgentArtifacts({
            files: [
              { id: label, path: `/uploads/${label}`, label, mimeType: "application/octet-stream" },
            ],
          })}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: `Open Files ${label}` }));
      expect(screen.queryByTestId("upload-sheet")).toBeNull();
      expect(openFile).toHaveBeenCalledWith(
        expect.objectContaining({
          location: expect.objectContaining({
            artifact: expect.objectContaining({ authority: "upload" }),
          }),
        }),
      );
    },
  );
  it("offers a screenshot tab from its lightbox using the conversation reference", () => {
    const openFile = vi.fn();
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        agentId="agent"
        onOpenWorkspaceFile={openFile}
        buckets={projectAgentArtifacts({
          screenshots: [{ id: metadata.id, label: metadata.fileName!, metadata }],
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Screenshots app-screenshot.png" }));
    expect(openFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open screenshot in tab" }));
    expect(openFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        location: expect.objectContaining({
          artifact: expect.objectContaining({
            authority: "screenshot",
            agentId: "agent",
            artifactId: "shot-1",
          }),
        }),
      }),
    );
    expect(screen.queryByTestId("lightbox")).toBeNull();
  });
  it("shows an empty state and no sections when nothing was sent", () => {
    render(<AgentArtifactsList serverId={SERVER_ID} buckets={projectAgentArtifacts({})} />);
    expect(screen.getByText(/No files, recordings or screenshots/)).toBeTruthy();
    expect(screen.queryByTestId("agent-artifacts-screenshot")).toBeNull();
    expect(screen.queryByText("Unavailable")).toBeNull();
  });

  it("renders only the kinds that hold linked items", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          screenshots: [{ id: "shot-1", label: "app-screenshot.png", metadata }],
          files: [
            {
              id: "doc-1",
              label: "notes.pdf",
              mimeType: "application/pdf",
              byteSize: 2048,
              path: "/home/user/.paseo/uploads/doc-1/notes.pdf",
            },
          ],
        })}
      />,
    );
    expect(screen.getByTestId("agent-artifacts-screenshot")).toBeTruthy();
    expect(screen.getByTestId("agent-artifacts-file")).toBeTruthy();
    expect(screen.queryByTestId("agent-artifacts-recording")).toBeNull();
  });

  it("opens a screenshot in the existing attachment lightbox", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          screenshots: [{ id: "shot-1", label: "app-screenshot.png", metadata }],
        })}
      />,
    );
    expect(screen.queryByTestId("lightbox")).toBeNull();
    expect(screen.getByTestId("thumb-shot-1")).toBeTruthy();
    // The name renders as stem plus extension, so a long stem can be shortened alone.
    expect(screen.getByTestId("agent-artifact-screenshot-shot-1").textContent).toContain(
      "app-screenshot.png",
    );
    expect(screen.getByText("app-screenshot")).toBeTruthy();
    expect(screen.getByText(".png")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Screenshots app-screenshot.png" }));
    expect(screen.getByTestId("lightbox").textContent).toBe("shot-1");
  });

  it("opens a replayed inline screenshot through its data URI", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          screenshots: [
            { id: "inline-1", label: "Screenshot", dataUri: "data:image/png;base64,AAAA" },
          ],
        })}
      />,
    );
    expect(screen.queryByTestId("lightbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Screenshots Screenshot" }));
    expect(screen.getByTestId("lightbox").textContent).toBe("data:image/png;base64,AAAA");
  });

  it("lists files and recordings as rows with a file-type placeholder", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          recordings: [
            {
              id: "rec-1",
              label: "clip.mp4",
              mimeType: "video/mp4",
              byteSize: 3 * 1024 * 1024,
              path: "/home/user/.paseo/uploads/rec-1/clip.mp4",
            },
          ],
          files: [
            {
              id: "doc-1",
              label: "notes.pdf",
              mimeType: "application/pdf",
              byteSize: 2048,
              path: "/home/user/.paseo/uploads/doc-1/notes.pdf",
            },
          ],
        })}
      />,
    );
    expect(screen.getByTestId("agent-artifact-file-doc-1").textContent).toContain("notes.pdf");
    expect(screen.getByTestId("agent-artifact-placeholder-doc-1")).toBeTruthy();
    expect(screen.getByTestId("agent-artifact-recording-rec-1").textContent).toContain("clip.mp4");
    expect(screen.getByTestId("agent-artifact-placeholder-rec-1")).toBeTruthy();
    expect(screen.getByTestId("agent-artifact-file-doc-1").textContent).toContain("PDF · 2.0 KB");
    expect(screen.getByTestId("agent-artifact-recording-rec-1").textContent).toContain(
      "MP4 · 3.0 MB",
    );
  });

  it("shows a calm no-longer-available row and does not open a deleted artifact", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          files: [
            {
              id: "gone-1",
              label: "gone.pdf",
              mimeType: "application/pdf",
              path: "/home/user/.paseo/uploads/chat-artifacts/gone.pdf",
              unavailable: true,
            },
          ],
        })}
      />,
    );
    expect(screen.getByText(/No longer available/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Files gone.pdf" }));
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
  });

  it("opens a file in the upload viewer and closes it again", () => {
    render(
      <AgentArtifactsList
        serverId={SERVER_ID}
        buckets={projectAgentArtifacts({
          files: [
            {
              id: "doc-1",
              label: "notes.pdf",
              mimeType: "application/pdf",
              byteSize: 2048,
              path: "/home/user/.paseo/uploads/doc-1/notes.pdf",
            },
          ],
        })}
      />,
    );
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Files notes.pdf" }));
    expect(screen.getByTestId("upload-sheet").textContent).toContain("notes.pdf");
    fireEvent.click(screen.getByRole("button", { name: "close-upload" }));
    expect(screen.queryByTestId("upload-sheet")).toBeNull();
  });
});
