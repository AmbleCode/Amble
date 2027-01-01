// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { isVideoFilePath } from "@/features/file-previews/local-video-preview/policy";
import { filePanelCatalog } from "./catalog";
import { buildFilePanelSettingsRows } from "./settings/rows";
import { resolveFilePanel, type FilePanelCandidate, type FilePanelFile } from "./resolve";

const builtins = filePanelCatalog([]);

const richMarkdown: FilePanelCandidate = {
  id: "plugin:notes/rich",
  builtin: false,
  files: { extensions: ["md"] },
};

function textFile(path: string): FilePanelFile {
  return { path, kind: "text" };
}

function candidateIds(file: FilePanelFile, candidates: readonly FilePanelCandidate[] = builtins) {
  return resolveFilePanel({ file, candidates, associations: {} }).candidates.map(
    (candidate) => candidate.id,
  );
}

function panelId(file: FilePanelFile, candidates: readonly FilePanelCandidate[] = builtins) {
  return resolveFilePanel({ file, candidates, associations: {} }).panel?.id ?? null;
}

describe("built-in file panels", () => {
  it("opens audio with the player and AVIF, BMP and ICO with the image panel", () => {
    for (const extension of ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"]) {
      for (const kind of ["binary", "text"] as const) {
        expect(candidateIds({ path: `take.${extension}`, kind })).toEqual(["builtin:audio"]);
      }
    }
    for (const extension of ["avif", "bmp", "ico", "BMP"]) {
      expect(panelId({ path: `logo.${extension}`, kind: "image" })).toBe("builtin:image");
    }
  });

  it("opens each rendered extension with its panel alone, never with Source beside it", () => {
    expect(candidateIds(textFile("README.md"))).toEqual(["builtin:markdown"]);
    expect(candidateIds(textFile("plan.html"))).toEqual(["builtin:html"]);
    expect(panelId(textFile("notes.markdown"))).toBe("builtin:markdown");
    expect(panelId(textFile("plan.html"))).toBe("builtin:html");
    expect(panelId(textFile("docs/PLAN.HTML"))).toBe("builtin:html");
    expect(panelId(textFile("plan.htm"))).toBe("builtin:html");
  });

  it("opens every other text file with Source, whatever its name", () => {
    for (const path of ["src/index.ts", "page.mdx", "index.html.erb", "Dockerfile", "LICENSE"]) {
      expect(candidateIds(textFile(path))).toEqual(["builtin:source"]);
    }
  });

  it("puts plugin panels after the built-in that claims the file, and before Source", () => {
    expect(candidateIds(textFile("README.md"), filePanelCatalog([richMarkdown]))).toEqual([
      "builtin:markdown",
      richMarkdown.id,
    ]);
    const onlyPlugin = filePanelCatalog([{ ...richMarkdown, files: { extensions: ["txt"] } }]);
    expect(candidateIds(textFile("notes.txt"), onlyPlugin)).toEqual([
      richMarkdown.id,
      "builtin:source",
    ]);
    expect(panelId(textFile("notes.txt"), onlyPlugin)).toBe(richMarkdown.id);
  });

  it("ignores a remembered Source for a file another built-in claims", () => {
    const resolution = resolveFilePanel({
      file: textFile("README.md"),
      candidates: builtins,
      associations: { "ext:md": "builtin:source" },
    });
    expect(resolution.panel?.id).toBe("builtin:markdown");
    expect(resolution.associatedPanelId).toBeNull();
  });

  it("opens a PDF with the PDF panel alone, whatever kind the host classified it as", () => {
    for (const kind of ["binary", "text", "image"] as const) {
      for (const path of ["report.pdf", "docs/SCAN.PDF"]) {
        expect(candidateIds({ path, kind })).toEqual(["builtin:pdf"]);
        expect(panelId({ path, kind })).toBe("builtin:pdf");
      }
    }
    expect(candidateIds({ path: "report.pdf.txt", kind: "text" })).toEqual(["builtin:source"]);
  });

  it("opens office, Apple, spreadsheet, e-book and archive files in their readers", () => {
    const documents = [
      ["proposal.docx", "builtin:office"],
      ["legacy-unicode.doc", "builtin:office"],
      ["report.odt", "builtin:office"],
      ["memo.rtf", "builtin:office"],
      ["roadmap.pptx", "builtin:office"],
      ["legacy-slides.ppt", "builtin:office"],
      ["roadmap.odp", "builtin:office"],
      ["notes.pages", "builtin:apple"],
      ["presentation.key", "builtin:apple"],
      ["presentation.keynote", "builtin:apple"],
      ["budget.xlsx", "builtin:spreadsheet"],
      ["budget.xls", "builtin:spreadsheet"],
      ["budget.xlsm", "builtin:spreadsheet"],
      ["budget.xlsb", "builtin:spreadsheet"],
      ["budget.numbers", "builtin:spreadsheet"],
      ["budget.ods", "builtin:spreadsheet"],
      ["budget.csv", "builtin:spreadsheet"],
      ["budget.tsv", "builtin:spreadsheet"],
      ["field-guide.epub", "builtin:ebook"],
      ["deliverables.zip", "builtin:archive"],
      ["deliverables.7z", "builtin:archive"],
      ["deliverables.tar", "builtin:archive"],
      ["deliverables.tar.gz", "builtin:archive"],
      ["deliverables.tgz", "builtin:archive"],
      ["deliverables.rar", "builtin:archive"],
    ] as const;
    for (const [path, panel] of documents) {
      for (const kind of ["binary", "text"] as const) {
        expect(candidateIds({ path, kind })).toEqual([panel]);
        expect(panelId({ path, kind })).toBe(panel);
      }
    }
  });

  it("opens video files in the player, whatever the host calls them", () => {
    for (const path of ["clip.mp4", "clip.M4V", "clip.mov", "clip.webm", "clip.ogv"]) {
      expect(isVideoFilePath(path)).toBe(true);
      for (const kind of ["binary", "text"] as const) {
        expect(candidateIds({ path, kind })).toEqual(["builtin:video"]);
      }
    }
  });

  it("keeps a plugin PDF panel beside the built-in, and a remembered choice of it", () => {
    const pluginPdf: FilePanelCandidate = { ...richMarkdown, files: { extensions: ["pdf"] } };
    const candidates = filePanelCatalog([pluginPdf]);
    const file: FilePanelFile = { path: "report.pdf", kind: "binary" };
    expect(candidateIds(file, candidates)).toEqual(["builtin:pdf", pluginPdf.id]);
    expect(
      resolveFilePanel({ file, candidates, associations: { "ext:pdf": pluginPdf.id } }).panel?.id,
    ).toBe(pluginPdf.id);
  });

  it("settings offers PDF a row only when a plugin also claims it", () => {
    const pluginPdf: FilePanelCandidate = { ...richMarkdown, files: { extensions: ["pdf"] } };
    const keys = (candidates: readonly FilePanelCandidate[]) =>
      buildFilePanelSettingsRows({ candidates, associations: {} }).map((row) => row.selectorKey);
    expect(keys(builtins)).not.toContain("ext:pdf");
    expect(keys(filePanelCatalog([pluginPdf]))).toContain("ext:pdf");
  });

  it("has no Source for files that are not text", () => {
    expect(candidateIds({ path: "firmware.bin", kind: "binary" })).toEqual([]);
  });

  it.each(["png", "jpg", "jpeg", "gif", "webp", "svg"])(
    "registers the image extension %s",
    (extension) => {
      const resolution = resolveFilePanel({
        file: { path: `/capture.${extension.toUpperCase()}`, kind: "image" },
        candidates: builtins,
        associations: { [`ext:${extension}`]: "builtin:markdown" },
      });
      expect(resolution.panel?.id).toBe("builtin:image");
      expect(
        resolveFilePanel({
          file: { path: "capture.png", kind: "binary" },
          candidates: builtins,
          associations: {},
        }).panel,
      ).toBeNull();
    },
  );
});
