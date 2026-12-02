import { describe, expect, it, vi } from "vitest";
import { requestArtifactDownloadToken, type DownloadableArtifact } from "./download";
import {
  classifyUploadPreview,
  formatByteSize,
  uploadPreviewIsTextual,
  uploadPreviewNeedsBytes,
  uploadPreviewNeedsExternalApp,
  uploadPreviewRpcMaxBytes,
} from "./upload-preview";

describe("artifact download authorization", () => {
  const artifact: DownloadableArtifact = {
    kind: "generated",
    id: "output",
    cwd: "/repo",
    path: "output/report.docx",
    label: "report.docx",
    mimeType: "application/octet-stream",
    tier: "deliverable",
  };
  const response = {
    requestId: "request",
    cwd: "/repo",
    path: "output/report.docx",
    token: "token",
    fileName: "report.docx",
    mimeType: "application/octet-stream",
    error: null,
  };

  it("opens generated files through workspace authorization and uploads through their original store", async () => {
    const client = {
      requestDownloadToken: vi.fn().mockResolvedValue(response),
      requestUploadDownloadToken: vi.fn().mockResolvedValue(response),
    };
    expect(await requestArtifactDownloadToken(client, artifact)).toEqual(response);
    expect(client.requestDownloadToken).toHaveBeenCalledWith("/repo", "output/report.docx");
    expect(client.requestUploadDownloadToken).not.toHaveBeenCalled();
    await requestArtifactDownloadToken(client, {
      kind: "file",
      id: "upload",
      label: "notes.pdf",
      path: "/uploads/notes.pdf",
      mimeType: "application/pdf",
    });
    expect(client.requestUploadDownloadToken).toHaveBeenCalledWith("/uploads/notes.pdf");
  });

  it("authorizes a working file through the workspace too, not the uploads root", async () => {
    const client = {
      requestDownloadToken: vi.fn().mockResolvedValue(response),
      requestUploadDownloadToken: vi.fn(),
    };
    await requestArtifactDownloadToken(client, {
      kind: "working",
      id: "src",
      cwd: "/repo",
      path: "src/index.ts",
      label: "index.ts",
      mimeType: "application/octet-stream",
      tier: "working",
    });
    expect(client.requestDownloadToken).toHaveBeenCalledWith("/repo", "src/index.ts");
    expect(client.requestUploadDownloadToken).not.toHaveBeenCalled();
  });

  it("preserves host refusal without trying another path or upload authority", async () => {
    const denied = { ...response, token: null, error: "Access denied" };
    const client = {
      requestDownloadToken: vi.fn().mockResolvedValue(denied),
      requestUploadDownloadToken: vi.fn(),
    };
    expect(await requestArtifactDownloadToken(client, artifact)).toEqual(denied);
    expect(client.requestDownloadToken).toHaveBeenCalledTimes(1);
    expect(client.requestUploadDownloadToken).not.toHaveBeenCalled();
  });
});

describe("classifyUploadPreview", () => {
  it("classifies by mime type first", () => {
    expect(classifyUploadPreview("image/png", "shot.bin")).toBe("image");
    expect(classifyUploadPreview("audio/mpeg; charset=binary", "clip.bin")).toBe("audio");
    expect(classifyUploadPreview("video/mp4", "clip.bin")).toBe("video");
    expect(classifyUploadPreview("text/markdown", "notes.bin")).toBe("markdown");
    expect(classifyUploadPreview("text/plain", "notes.bin")).toBe("text");
    expect(classifyUploadPreview("application/json", "data.bin")).toBe("text");
  });

  it("separates markdown from plain source, and unknown binaries from documents", () => {
    expect(classifyUploadPreview("application/octet-stream", "main.ts")).toBe("text");
    expect(classifyUploadPreview("application/octet-stream", "README.md")).toBe("markdown");
    expect(classifyUploadPreview("application/octet-stream", "spec.mdx")).toBe("markdown");
    expect(classifyUploadPreview("application/octet-stream", "tracker.csv")).toBe("spreadsheet");
    expect(classifyUploadPreview("application/octet-stream", "archive.zip")).toBe("document");
    expect(classifyUploadPreview("", "unknown")).toBe("binary");
  });

  it("routes office, ebook and archive formats to the bounded document reader", () => {
    expect(classifyUploadPreview("application/pdf", "report.pdf")).toBe("pdf");
    expect(classifyUploadPreview("text/plain", "report.PDF")).toBe("pdf");
    expect(classifyUploadPreview("application/octet-stream", "report.docx")).toBe("document");
    expect(classifyUploadPreview("application/octet-stream", "budget.xlsx")).toBe("spreadsheet");
    expect(classifyUploadPreview("application/octet-stream", "deck.pptx")).toBe("document");
    expect(classifyUploadPreview("application/octet-stream", "plan.pages")).toBe("document");
    expect(classifyUploadPreview("application/octet-stream", "book.epub")).toBe("document");
  });

  it("recognizes media extensions when the declared mime type is generic", () => {
    expect(classifyUploadPreview("application/octet-stream", "diagram.svg")).toBe("image");
    expect(classifyUploadPreview("application/octet-stream", "photo.HEIC")).toBe("image");
    expect(classifyUploadPreview("", "screenshot.png")).toBe("image");
    expect(classifyUploadPreview("application/octet-stream", "take.wav")).toBe("audio");
    expect(classifyUploadPreview("application/octet-stream", "clip.mov")).toBe("video");
    expect(classifyUploadPreview("application/pdf", "notes.pdf")).toBe("pdf");
  });
});

describe("uploadPreviewIsTextual", () => {
  it("covers markdown and text, and nothing rendered as media or a document", () => {
    expect(uploadPreviewIsTextual("markdown")).toBe(true);
    expect(uploadPreviewIsTextual("text")).toBe(true);
    for (const kind of ["image", "audio", "video", "document", "binary"] as const) {
      expect(uploadPreviewIsTextual(kind)).toBe(false);
    }
  });
});

describe("uploadPreviewNeedsExternalApp", () => {
  it("is true only for the kinds this app cannot render", () => {
    expect(uploadPreviewNeedsExternalApp("document")).toBe(false);
    expect(uploadPreviewNeedsExternalApp("binary")).toBe(true);
    for (const kind of ["image", "audio", "video", "markdown", "text"] as const) {
      expect(uploadPreviewNeedsExternalApp(kind)).toBe(false);
    }
  });
});

describe("uploadPreviewNeedsBytes", () => {
  it("fetches previewable kinds and skips external-app or unplayable video", () => {
    expect(uploadPreviewNeedsBytes("text", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewNeedsBytes("markdown", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewNeedsBytes("image", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewNeedsBytes("audio", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewNeedsBytes("video", { canPlayVideo: true })).toBe(true);
    expect(uploadPreviewNeedsBytes("video", { canPlayVideo: false })).toBe(false);
    expect(uploadPreviewNeedsBytes("document", { canPlayVideo: true })).toBe(true);
    expect(uploadPreviewNeedsBytes("binary", { canPlayVideo: true })).toBe(false);
  });
});

describe("uploadPreviewRpcMaxBytes", () => {
  it("bounds PDFs and renders them in the app instead of an external-only handoff", () => {
    expect(uploadPreviewRpcMaxBytes("pdf")).toBe(50 * 1024 * 1024);
    expect(uploadPreviewNeedsBytes("pdf", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewIsTextual("pdf")).toBe(false);
    expect(uploadPreviewNeedsExternalApp("pdf")).toBe(false);
  });
  it("classifies and bounds spreadsheet bytes on every session route", () => {
    expect(classifyUploadPreview("text/csv", "data.csv")).toBe("spreadsheet");
    expect(classifyUploadPreview("application/octet-stream", "data.ODS")).toBe("spreadsheet");
    expect(uploadPreviewRpcMaxBytes("spreadsheet")).toBe(8 * 1024 * 1024);
    expect(uploadPreviewNeedsBytes("spreadsheet", { canPlayVideo: false })).toBe(true);
    expect(uploadPreviewIsTextual("spreadsheet")).toBe(false);
    expect(uploadPreviewNeedsExternalApp("spreadsheet")).toBe(false);
  });
  it("bounds image, audio and text reads and keeps video direct-only", () => {
    expect(uploadPreviewRpcMaxBytes("image")).toBe(20 * 1024 * 1024);
    expect(uploadPreviewRpcMaxBytes("text")).toBe(2 * 1024 * 1024);
    expect(uploadPreviewRpcMaxBytes("markdown")).toBe(2 * 1024 * 1024);
    expect(uploadPreviewRpcMaxBytes("audio")).toBe(32 * 1024 * 1024);
    expect(uploadPreviewRpcMaxBytes("video")).toBeNull();
    expect(uploadPreviewRpcMaxBytes("document")).toBe(16 * 1024 * 1024);
    expect(uploadPreviewRpcMaxBytes("binary")).toBeNull();
  });
});

describe("formatByteSize", () => {
  it("formats sizes with sensible units", () => {
    expect(formatByteSize(undefined)).toBeNull();
    expect(formatByteSize(0)).toBeNull();
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");
    expect(formatByteSize(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});
