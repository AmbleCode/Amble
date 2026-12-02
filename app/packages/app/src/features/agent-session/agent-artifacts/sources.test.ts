import { describe, expect, it } from "vitest";
import type { AgentAttachment, UploadedFileAttachment } from "@getpaseo/protocol/messages";
import type { AttachmentMetadata } from "@/attachments/types";
import {
  createUserMessage,
  type AssistantMessageItem,
  type StreamItem,
  type AgentToolCallData,
} from "@/types/stream";
import { collectLinkedArtifacts, isRecordingMimeType, streamHasLinkedArtifacts } from "./sources";

const metadata: AttachmentMetadata = {
  id: "shot-1",
  mimeType: "image/png",
  storageType: "desktop-file",
  storageKey: "/tmp/app-screenshot.png",
  fileName: "app-screenshot.png",
  byteSize: 1024,
  createdAt: 1_700_000_000_000,
};

function uploadedFile(
  patch: Partial<UploadedFileAttachment> & { id: string; mimeType: string; fileName: string },
): UploadedFileAttachment {
  return {
    type: "uploaded_file",
    size: 2048,
    path: `/home/user/.paseo/uploads/${patch.id}/${patch.fileName}`,
    ...patch,
  };
}

function textAttachment(): AgentAttachment {
  return { type: "text", mimeType: "text/plain", text: "previous conversation" };
}

function assistantItem(): AssistantMessageItem {
  return { kind: "assistant_message", id: "a1", text: "ok", timestamp: new Date(0) };
}

function fileTool(
  detail: AgentToolCallData["detail"],
  status: AgentToolCallData["status"] = "completed",
): StreamItem {
  return {
    kind: "tool_call",
    id: "tool",
    timestamp: new Date(0),
    payload: {
      source: "agent",
      data: { provider: "codex", callId: "call", name: "write", detail, status, error: null },
    },
  };
}

describe("isRecordingMimeType", () => {
  it("classifies audio and video uploads as recordings", () => {
    expect(isRecordingMimeType("video/mp4")).toBe(true);
    expect(isRecordingMimeType("audio/mpeg")).toBe(true);
    expect(isRecordingMimeType("image/png")).toBe(false);
    expect(isRecordingMimeType("application/pdf")).toBe(false);
  });
});

describe("collectLinkedArtifacts", () => {
  it("retains created and linked spreadsheets in Artifacts across history reconstruction", () => {
    const paths = [
      "output/budget.xlsx",
      "output/budget.xlsm",
      "output/budget.xls",
      "output/budget.ods",
      "output/budget.csv",
      "output/budget.tsv",
    ];
    const writes = paths.map((filePath) => fileTool({ type: "write", filePath }));
    const reply = { ...assistantItem(), text: paths.map((path) => `[Budget](${path})`).join("\n") };
    const collected = collectLinkedArtifacts([...writes, reply], "/repo").generated;
    expect(collected).toHaveLength(paths.length);
    expect(collected?.map((item) => item.path).sort()).toEqual([...paths].sort());
    expect(collected?.every((item) => item.tier === "deliverable")).toBe(true);
    expect(
      collectLinkedArtifacts([reply, ...writes], "/repo")
        .generated?.map((item) => item.id)
        .sort(),
    ).toEqual(collected?.map((item) => item.id).sort());
  });
  it("collects a written document as a deliverable, including markdown and plain text", () => {
    // A tracker, spec or note the agent authors is the result of the run, not working
    // material. These used to be dropped by the extension filter and never listed.
    const paths = ["README.md", "AGENTS.md", "docs/design.markdown", "spec.mdx", "notes.txt"];
    const items = paths.map((filePath) => fileTool({ type: "write", filePath }));
    expect(collectLinkedArtifacts(items, "/repo").generated).toEqual(
      paths
        .map((filePath) => ({ filePath, tier: "deliverable" }))
        .map(({ filePath, tier }) => ({
          id: `generated:/repo/${filePath}`,
          label: filePath.split("/").pop(),
          path: filePath,
          cwd: "/repo",
          mimeType: "application/octet-stream",
          tier,
          capturedAt: 0,
        })),
    );
  });

  it("keeps source, config and logs in the working tier instead of dropping them", () => {
    const paths = [
      "src/app.tsx",
      "scripts/build.py",
      "styles.css",
      "index.html",
      "package.json",
      "output/data.json",
      "config.yaml",
      "debug.log",
    ];
    const items: StreamItem[] = [
      ...paths.map((filePath) => fileTool({ type: "write", filePath })),
      {
        ...assistantItem(),
        text: paths.map((path) => `[Changed file](${path}) and \`${path}\``).join("\n"),
      },
    ];
    const generated = collectLinkedArtifacts(items, "/repo").generated ?? [];
    expect(generated.map((item) => item.label).sort()).toEqual(
      [
        "app.tsx",
        "build.py",
        "config.yaml",
        "data.json",
        "debug.log",
        "index.html",
        "package.json",
        "styles.css",
      ].sort(),
    );
    // Every one of them is working material, so none of them claims to be a result.
    expect(generated.every((item) => item.tier === "working")).toBe(true);
    expect(streamHasLinkedArtifacts(items, "/repo")).toBe(true);
  });

  it("does not list a linked working file, because a link is not a creation claim", () => {
    const reply = {
      ...assistantItem(),
      text: "[Component](src/app.tsx) and [Config](package.json) and [Page](index.html)",
    };
    expect(collectLinkedArtifacts([reply], "/repo").generated).toBeUndefined();
    expect(streamHasLinkedArtifacts([reply], "/repo")).toBe(false);
  });

  it("does not promote existing files to artifacts just because they were edited", () => {
    const edits = ["report.pdf", "report.docx", "data.csv", "assets/icon.png"].map((filePath) =>
      fileTool({ type: "edit", filePath }),
    );
    expect(collectLinkedArtifacts(edits, "/repo").generated).toBeUndefined();
    expect(streamHasLinkedArtifacts(edits, "/repo")).toBe(false);
    const created = fileTool({ type: "write", filePath: "report.pdf" });
    expect(
      collectLinkedArtifacts([created, ...edits], "/repo").generated?.map((item) => item.label),
    ).toEqual(["report.pdf"]);
  });

  it("deduplicates successful writes and reply links across loaded history windows", () => {
    const write = fileTool({ type: "write", filePath: "output/report.pdf" });
    const reply = {
      ...assistantItem(),
      text: "[report](/repo/output/report.pdf) and `output/report.pdf`",
    };
    const sources = collectLinkedArtifacts([write, reply, write], "/repo");
    expect(sources.generated).toHaveLength(1);
    expect(sources.generated?.[0].path).toBe("output/report.pdf");
    expect(collectLinkedArtifacts([{ ...reply }], "/repo").generated?.[0].id).toBe(
      sources.generated?.[0].id,
    );
  });

  it("includes completed document writes, but excludes reads, failed writes, and code changes", () => {
    const items = [
      fileTool({ type: "write", filePath: "report.docx" }),
      fileTool({ type: "write", filePath: "data.csv" }),
      fileTool({ type: "read", filePath: "input.pdf" }),
      fileTool({ type: "write", filePath: "failed.pdf" }, "failed"),
      fileTool({ type: "write", filePath: "pending.pdf" }, "running"),
      fileTool({ type: "write", filePath: "canceled.pdf" }, "canceled"),
      fileTool({ type: "edit", filePath: "src/app.tsx" }),
      fileTool({ type: "shell", command: "echo report.pdf", output: "report.pdf" }),
    ];
    expect(collectLinkedArtifacts(items, "/repo").generated?.map((item) => item.label)).toEqual([
      "report.docx",
      "data.csv",
    ]);
  });

  it("keeps documents, images, spreadsheets, presentations, archives and media handy", () => {
    const paths = [
      "report.PDF",
      "letter.docx",
      "budget.xlsx",
      "slides.pptx",
      "export.csv",
      "picture.png",
      "illustration.svg",
      "recording.mp3",
      "demo.mp4",
      "deliverables.zip",
    ];
    const items = paths.map((filePath) => fileTool({ type: "write", filePath }));
    expect(collectLinkedArtifacts(items, "/repo").generated?.map((item) => item.label)).toEqual(
      paths,
    );
  });

  it("ignores remote URLs, code examples, malformed links, and relative traversal", () => {
    const reply = {
      ...assistantItem(),
      text: [
        "[web](https://example.com/report.pdf)",
        "![remote](//example.com/chart.png)",
        "[escape](../private.pdf)",
        "[encoded](%2E%2E/private.pdf)",
        "[bad](output/%FF.pdf)",
        "[control](output/%00.pdf)",
        "[network](file://other-host/private.pdf)",
        "![remote](https:%2F%2Fexample.com/chart.png)",
        "![drive-relative](C:chart.png)",
        "![bad Windows path](C:%5Crepo%5C%FF.png)",
        "![Windows control](C:%5Crepo%5C%00.png)",
        "[source](src/app.tsx)",
        "```md\n[example](output/example.pdf)\n```",
      ].join("\n"),
    };
    expect(collectLinkedArtifacts([reply], "/repo").generated).toBeUndefined();
    expect(streamHasLinkedArtifacts([reply], "/repo")).toBe(false);
  });

  it("uses the existing chat file target for provider images saved outside the workspace", () => {
    const reply = {
      ...assistantItem(),
      text: "![generated](file:///tmp/paseo-attachments-id/image.png)",
    };
    expect(collectLinkedArtifacts([reply], "/repo").generated?.[0]).toMatchObject({
      label: "image.png",
      cwd: "/",
      path: "/tmp/paseo-attachments-id/image.png",
      mimeType: "image/png",
    });
  });

  it("resolves Windows output paths and keeps same-named files in different folders", () => {
    const reply = {
      ...assistantItem(),
      text: "[one](file:///C:/repo/one/report.pdf)\n[two](two/report.pdf)",
    };
    expect(
      collectLinkedArtifacts([reply], "C:\\repo").generated?.map(({ cwd, path }) => ({
        cwd,
        path,
      })),
    ).toEqual([
      { cwd: "C:\\repo", path: "one/report.pdf" },
      { cwd: "C:\\repo", path: "two/report.pdf" },
    ]);
  });

  it.each([
    String.raw`C:\repo\agent_performance.png`,
    "C:%5Crepo%5Cagent_performance.png",
    "C:%2Frepo%2Fagent_performance.png",
  ])("collects a chat image with a Markdown-encoded Windows path: %s", (source) => {
    const reply = {
      ...assistantItem(),
      text: `Here's the copyable PNG:\n\n![Agent performance](${source})`,
    };
    expect(streamHasLinkedArtifacts([reply], "C:\\repo")).toBe(true);
    expect(collectLinkedArtifacts([reply], "C:\\repo").generated).toEqual([
      {
        id: "generated:C:/repo/agent_performance.png",
        label: "agent_performance.png",
        path: "agent_performance.png",
        cwd: "C:\\repo",
        mimeType: "image/png",
        tier: "deliverable",
        capturedAt: 0,
      },
    ]);
  });

  it("deduplicates Windows chat images with writes and file-URI links after history replay", () => {
    const reply = {
      ...assistantItem(),
      text: String.raw`![Agent performance](C:\repo\output\agent_performance.png)
[Download](file:///C:/repo/output/agent_performance.png)`,
    };
    const sources = collectLinkedArtifacts(
      [fileTool({ type: "write", filePath: "output/agent_performance.png" }), reply],
      "C:\\repo",
    );
    expect(sources.generated).toHaveLength(1);
    expect(collectLinkedArtifacts([{ ...reply }], "C:\\repo").generated).toEqual(sources.generated);
  });

  it("collects encoded provider image paths outside the Windows workspace with the chat read target", () => {
    const reply = {
      ...assistantItem(),
      text: String.raw`![Image](<C:\Users\Person\AppData\Local\Temp\paseo-attachments-id\generated image.png>)`,
    };
    expect(collectLinkedArtifacts([reply], "D:\\repo").generated?.[0]).toMatchObject({
      label: "generated image.png",
      cwd: "C:/",
      path: "C:/Users/Person/AppData/Local/Temp/paseo-attachments-id/generated image.png",
      mimeType: "image/png",
    });
  });

  it("recomputes availability when the workspace arrives and when a streamed reply gains a file", () => {
    const items = [{ ...assistantItem(), text: "[report](output/report.pdf)" }];
    expect(streamHasLinkedArtifacts(items)).toBe(false);
    expect(streamHasLinkedArtifacts(items, "/repo")).toBe(true);
    expect(collectLinkedArtifacts(items, "/other").generated?.[0].cwd).toBe("/other");
    expect(streamHasLinkedArtifacts([assistantItem()], "/repo")).toBe(false);
    expect(
      streamHasLinkedArtifacts([{ ...assistantItem(), text: "[report](report.pdf)" }], "/repo"),
    ).toBe(true);
  });

  it("collects generated images and documents from saved assistant replies", () => {
    const items: StreamItem[] = [
      {
        ...assistantItem(),
        text: "![Preview](file:///repo/output/chart.png)\n[PDF](output/report.pdf)\n[Word](<output/Project Notes.docx>)",
      },
    ];
    const sources = collectLinkedArtifacts(items, "/repo");
    expect(sources.generated?.map(({ label, path, cwd }) => ({ label, path, cwd }))).toEqual([
      { label: "chart.png", path: "output/chart.png", cwd: "/repo" },
      { label: "report.pdf", path: "output/report.pdf", cwd: "/repo" },
      { label: "Project Notes.docx", path: "output/Project Notes.docx", cwd: "/repo" },
    ]);
    expect(streamHasLinkedArtifacts(items, "/repo")).toBe(true);
  });

  it("takes images and uploads from user messages and ignores other content", () => {
    const items: StreamItem[] = [
      assistantItem(),
      createUserMessage({
        id: "m1",
        text: "",
        timestamp: new Date(0),
        images: [metadata],
        attachments: [
          uploadedFile({ id: "rec", mimeType: "video/mp4", fileName: "clip.mp4" }),
          uploadedFile({ id: "doc", mimeType: "application/pdf", fileName: "notes.pdf" }),
          textAttachment(),
        ],
      }),
    ];
    const sources = collectLinkedArtifacts(items);
    expect(sources.screenshots?.map((item) => item.id)).toEqual(["shot-1"]);
    expect(sources.recordings?.map((item) => item.id)).toEqual(["rec"]);
    expect(sources.files?.map((item) => item.id)).toEqual(["doc"]);
  });

  it("collects daemon inline images as screenshots after history replay", () => {
    const items: StreamItem[] = [
      createUserMessage({
        id: "m1",
        text: "[Image #1]",
        timestamp: new Date(0),
        inlineImages: [{ id: "remote-image:0", mimeType: "image/png", data: "iVBORw0KGgo=" }],
      }),
    ];
    const sources = collectLinkedArtifacts(items);
    expect(sources.screenshots).toEqual([
      {
        id: "remote-image:0",
        label: "Screenshot",
        dataUri: "data:image/png;base64,iVBORw0KGgo=",
      },
    ]);
    expect(streamHasLinkedArtifacts(items)).toBe(true);
  });

  it("keeps one entry per attachment id when a message repeats it", () => {
    const image = { ...metadata };
    const items: StreamItem[] = [
      createUserMessage({ id: "m1", text: "", timestamp: new Date(0), images: [image, image] }),
      createUserMessage({
        id: "m2",
        text: "",
        timestamp: new Date(0),
        attachments: [
          uploadedFile({ id: "doc", mimeType: "application/pdf", fileName: "notes.pdf" }),
          uploadedFile({ id: "doc", mimeType: "application/pdf", fileName: "notes.pdf" }),
        ],
      }),
    ];
    const sources = collectLinkedArtifacts(items);
    expect(sources.screenshots).toHaveLength(1);
    expect(sources.files).toHaveLength(1);
  });

  it("returns empty sources for missing or empty streams", () => {
    expect(collectLinkedArtifacts(undefined)).toEqual({
      screenshots: [],
      recordings: [],
      files: [],
    });
    expect(collectLinkedArtifacts([])).toEqual({ screenshots: [], recordings: [], files: [] });
  });
});

describe("streamHasLinkedArtifacts", () => {
  it("is false for no stream, assistant turns and non-file attachments", () => {
    expect(streamHasLinkedArtifacts(undefined)).toBe(false);
    expect(streamHasLinkedArtifacts([])).toBe(false);
    expect(streamHasLinkedArtifacts([assistantItem()])).toBe(false);
    const textOnly = createUserMessage({
      id: "m1",
      text: "hello",
      timestamp: new Date(0),
      attachments: [textAttachment()],
    });
    expect(streamHasLinkedArtifacts([textOnly])).toBe(false);
  });

  it("is true when a user message carries an image or upload", () => {
    const withImage = createUserMessage({
      id: "m1",
      text: "",
      timestamp: new Date(0),
      images: [metadata],
    });
    const withFile = createUserMessage({
      id: "m2",
      text: "",
      timestamp: new Date(0),
      attachments: [
        uploadedFile({ id: "doc", mimeType: "application/pdf", fileName: "notes.pdf" }),
      ],
    });
    expect(streamHasLinkedArtifacts([withImage])).toBe(true);
    expect(streamHasLinkedArtifacts([withFile])).toBe(true);
  });
});
