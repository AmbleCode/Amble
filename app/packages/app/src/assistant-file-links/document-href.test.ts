import { describe, expect, it } from "vitest";
import { classifyForResolution } from "./resolver";

const context = { workspaceRoot: "/project", documentPath: "examples/readers/README.md" };
function file(href: string, scope = context) {
  const resolution = classifyForResolution({ href }, scope);
  expect(resolution.kind).toBe("resolved");
  if (resolution.kind !== "resolved" || resolution.value.kind !== "file") {
    throw new Error(`Not a document file link: ${href}`);
  }
  return resolution.value.target;
}

describe("document file links", () => {
  it.each(["proposal.docx", "budget.numbers", "deliverables.7z", "memo.rtf", "LICENSE"])(
    "opens the exact sibling %s without a suffix search",
    (name) => expect(file(name).path).toBe(`/project/examples/readers/${name}`),
  );
  it.each([
    ["./report.odt", "/project/examples/readers/report.odt"],
    ["../report.odt", "/project/examples/report.odt"],
    ["../../notes.md", "/project/notes.md"],
    ["../other/report%20and%23.md", "/project/examples/other/report and#.md"],
    ["folder\\report.docx", "/project/examples/readers/folder/report.docx"],
  ])("resolves %s from the source document folder", (href, expected) => {
    expect(file(href).path).toBe(expected);
  });
  it.each(["../source.ts:12-16", "../source.ts#L12-L16"])("keeps line ranges for %s", (href) => {
    expect(file(href)).toMatchObject({
      path: "/project/examples/source.ts",
      lineStart: 12,
      lineEnd: 16,
    });
  });
  it("handles a Windows source and parent link with encoded spaces", () => {
    expect(
      file("../report%20final.docx", {
        workspaceRoot: "C:/Projects/Demo",
        documentPath: "docs/README.md",
      }).path,
    ).toBe("C:/Projects/Demo/report final.docx");
  });
  it("uses an absolute source document outside the workspace without changing host authority", () => {
    expect(file("report.docx", { ...context, documentPath: "/other/docs/README.md" }).path).toBe(
      "/other/docs/report.docx",
    );
  });
  it("preserves percent and hash characters in the source folder", () => {
    expect(file("report.docx", { ...context, documentPath: "100%20 #done/README.md" }).path).toBe(
      "/project/100%20 #done/report.docx",
    );
  });
  it("preserves explicit absolute and home-relative link policy", () => {
    expect(file("/elsewhere/notes.md").path).toBe("/elsewhere/notes.md");
    expect(file("~/notes.md").path).toBe("~/notes.md");
  });
  it("keeps external URLs on the existing URL route", () => {
    expect(classifyForResolution({ href: "https://example.org/guide?q=1#part" }, context)).toEqual({
      kind: "resolved",
      value: { kind: "external", url: "https://example.org/guide?q=1#part" },
    });
  });
  it.each(["", "#section", "report.docx?download=1", "report\u0000.docx"])(
    "ignores invalid local target %s",
    (href) => {
      expect(classifyForResolution({ href }, context)).toEqual({
        kind: "resolved",
        value: { kind: "ignored" },
      });
    },
  );
  it("does not guess another filename when the source document cannot be resolved", () => {
    expect(
      classifyForResolution({ href: "report.md" }, { documentPath: "docs/README.md" }),
    ).toEqual({
      kind: "resolved",
      value: { kind: "ignored" },
    });
  });
  it("retains inferred chat lookup while authored links name an exact destination", () => {
    expect(
      classifyForResolution(
        { href: "report.md", sourceType: "inline-code" },
        { workspaceRoot: "/project" },
      ).kind,
    ).toBe("needsLookup");
    expect(
      classifyForResolution({ href: "report.md" }, { workspaceRoot: "/project" }),
    ).toMatchObject({
      kind: "resolved",
      value: { kind: "file", target: { path: "/project/report.md" } },
    });
  });
});
