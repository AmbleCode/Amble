import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { toReadableAttachment } from "./model";

// Shows the key and its values, so the assertions do not depend on a locale.
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

function read(attachment: unknown) {
  const result = toReadableAttachment(attachment as AgentAttachment, t);
  return {
    cannotPreview: result.cannotPreview,
    sections: result.sections.map(({ key: _key, ...section }) => section),
  };
}

describe("toReadableAttachment", () => {
  it("shows a text attachment exactly as it was sent", () => {
    const text = "  line one\n\n    indented line two";
    expect(read({ type: "text", text })).toEqual({
      cannotPreview: false,
      sections: [{ text, preformatted: true }],
    });
  });

  it("shows review comments with their file, line and diff context", () => {
    expect(
      read({
        type: "review",
        cwd: "/repo",
        baseRef: "main",
        comments: [
          {
            filePath: "src/a.ts",
            lineNumber: 7,
            body: "Rename this",
            context: {
              hunkHeader: "@@ -6,2 +6,2 @@",
              lines: [
                { type: "context", content: "const a = 1;" },
                { type: "remove", content: "const b = 2;" },
                { type: "add", content: "const c = 2;" },
              ],
            },
          },
        ],
      }),
    ).toEqual({
      cannotPreview: false,
      sections: [
        { text: "attachmentReader.location: /repo" },
        { text: "attachmentReader.baseRef: main" },
        {
          heading: 'attachmentReader.commentLine {"file":"src/a.ts","line":7}',
          text: "Rename this\n@@ -6,2 +6,2 @@\n const a = 1;\n-const b = 2;\n+const c = 2;",
          preformatted: true,
        },
      ],
    });
  });

  it("leaves out the base of a review that has none", () => {
    expect(read({ type: "review", cwd: "/repo", baseRef: null, comments: [] }).sections).toEqual([
      { text: "attachmentReader.location: /repo" },
    ]);
  });

  it.each(["github_pr", "forge_change_request"])(
    "shows the link, branches and body of a %s",
    (type) => {
      expect(
        read({
          type,
          url: "https://example.test/pull/1",
          headRefName: "feature",
          baseRefName: "main",
          body: "What it does",
        }),
      ).toEqual({
        cannotPreview: false,
        sections: [
          { text: "attachmentReader.link: https://example.test/pull/1" },
          { text: "attachmentReader.branches: feature → main" },
          { text: "What it does" },
        ],
      });
    },
  );

  it.each([null, undefined, "", "   \n"])("shows no empty body section for %j", (body) => {
    expect(read({ type: "github_pr", url: "https://example.test/pull/1", body }).sections).toEqual([
      { text: "attachmentReader.link: https://example.test/pull/1" },
    ]);
  });

  it.each(["github_issue", "forge_issue"])("shows the link and body of a %s", (type) => {
    expect(read({ type, url: "https://example.test/issues/2", body: "It breaks" })).toEqual({
      cannotPreview: false,
      sections: [
        { text: "attachmentReader.link: https://example.test/issues/2" },
        { text: "It breaks" },
      ],
    });
  });

  it.each([
    [0, "0 B"],
    [1023, "1023 B"],
    [1024, "1.0 KB"],
    [1024 * 1024 - 1, "1024.0 KB"],
    [1024 * 1024, "1.0 MB"],
    [5.5 * 1024 * 1024, "5.5 MB"],
  ])("says an uploaded file of %i bytes cannot be previewed and shows %s", (size, shown) => {
    expect(
      read({
        type: "uploaded_file",
        id: "u1",
        fileName: "report.pdf",
        mimeType: "application/pdf",
        size,
        path: "/private/host/path/report.pdf",
      }),
    ).toEqual({
      cannotPreview: true,
      sections: [
        { text: `attachmentReader.size {"size":"${shown}"}` },
        { text: 'attachmentReader.type {"type":"application/pdf"}' },
      ],
    });
  });

  it("gives two identical comments different keys, so both are drawn", () => {
    const comment = {
      filePath: "src/a.ts",
      lineNumber: 7,
      body: "Same",
      context: { hunkHeader: "@@", lines: [] },
    };
    const { sections } = toReadableAttachment(
      {
        type: "review",
        cwd: "/repo",
        comments: [comment, comment],
      } as unknown as AgentAttachment,
      t,
    );
    expect(sections).toHaveLength(3);
    expect(new Set(sections.map((section) => section.key)).size).toBe(3);
  });
});
