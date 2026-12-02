import { OFFICE_LIMITS as limits, OfficeReadError, type OfficeDocument } from "./model.js";
import { readOfficePackage } from "./package.js";
import { descendants, parseOfficeXml } from "./xml.js";
import { OutputBudget } from "./content.js";
import { readWord, readOpenDocument, readPresentation } from "./structured-formats.js";
import { readRtf } from "./rtf.js";

const limitations =
  "Content preview. Original page layout, fonts, images, charts, equations, animations and embedded objects are not reproduced. Merged/repeated ODF cells and namespace-prefix variants may differ; OpenDocument slides may include notes. Links and macros are inactive.";
/** Pure, in-memory decoder: no URLs, filesystem, network, host APIs or document execution. */
export async function readOfficeDocument(
  bytes: Uint8Array,
  fileName: string,
): Promise<OfficeDocument> {
  try {
    if (bytes.length > limits.compressedBytes) throw new OfficeReadError("OFFICE_LIMIT");
    const format = fileName.split(".").pop()?.toLowerCase() ?? "";
    if (format === "doc" || format === "ppt")
      return await (await import("./ole.js")).readLegacyOffice(bytes, format);
    if (format === "rtf")
      return {
        format: "RTF",
        pages: [{ title: "Document", blocks: readRtf(bytes) }],
        presentation: false,
        limitations,
      };
    if (!["docx", "odt", "pptx", "odp"].includes(format))
      throw new OfficeReadError("OFFICE_UNSUPPORTED");
    const budget = new OutputBudget();
    const xmlBudget = { nodes: 0, text: 0, attributes: 0 };
    const files = await readOfficePackage(
      bytes,
      (name) =>
        name === "word/document.xml" ||
        name === "content.xml" ||
        name === "META-INF/manifest.xml" ||
        name === "ppt/presentation.xml" ||
        name === "ppt/_rels/presentation.xml.rels" ||
        /^ppt\/slides\/slide\d+\.xml$/.test(name),
    );
    if (files.has("META-INF/manifest.xml")) {
      const manifest = await parseOfficeXml(files.get("META-INF/manifest.xml")!, xmlBudget);
      if (descendants(manifest, "manifest:encryption-data").length)
        throw new OfficeReadError("OFFICE_ENCRYPTED");
    }
    const xml = async (name: string) => {
      const data = files.get(name);
      if (!data) throw new OfficeReadError("OFFICE_INVALID");
      return parseOfficeXml(data, xmlBudget);
    };
    let pages: OfficeDocument["pages"];
    if (format === "docx") pages = await readWord(xml, budget);
    else if (format === "odt" || format === "odp")
      pages = await readOpenDocument(xml, format, budget);
    else pages = await readPresentation(xml, budget);
    if (!pages.length) throw new OfficeReadError("OFFICE_INVALID");
    return {
      format: format.toUpperCase(),
      pages,
      presentation: format === "pptx" || format === "odp",
      limitations,
    };
  } catch (error) {
    if (error instanceof OfficeReadError) throw error;
    throw new OfficeReadError("OFFICE_INVALID");
  }
}
