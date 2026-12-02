import { requireLayoutActive, isLayoutCancellation, type LayoutActivity } from "./layout/activity";
import {
  ArchiveError,
  decodeArchiveText,
  openZip,
  refuse,
  safeArchivePath,
} from "@/features/file-previews/archive-preview";
import type { ArchiveMember } from "@/features/file-previews/archive-preview";
export const EBOOK_LIMITS = {
  xml: 512 * 1024,
  chapters: 500,
  chapter: 1024 * 1024,
  text: 512 * 1024,
  blocks: 4000,
  depth: 128,
  nodes: 20000,
} as const;
export interface EbookBlock {
  kind: "heading" | "paragraph" | "list" | "pre";
  text: string;
}
export type EbookRendition = "reflowable" | "pre-paginated";
export type FontObfuscation = "idpf" | "adobe";
export interface EbookChapter {
  id: string;
  path: string;
  label: string;
  /** Manifest media type: XHTML, HTML, or an SVG content document. */
  mediaType: string;
  /** The itemref's rendition override, else the publication's. */
  rendition: EbookRendition;
  read(): Promise<EbookBlock[]>;
  /** The chapter document as text, bounded by `EBOOK_LIMITS.chapter`. */
  source(): Promise<string>;
}
/** A manifest-declared package member; nothing outside the manifest is ever offered. */
export interface EbookResource {
  path: string;
  mediaType: string;
  /** Declared uncompressed size; callers check it before `read`. */
  size: number;
  obfuscation?: FontObfuscation;
  read(): Promise<Uint8Array>;
}
export interface EbookPackage {
  /** Manifest member at an already resolved archive path. */
  resource(path: string): EbookResource | undefined;
  /** Resolve a package-relative reference from a content document, or undefined if unsafe/external. */
  resolve(base: string, href: string): string | undefined;
  /** The unique identifier text used as the IDPF font obfuscation key. */
  identifier: string;
  rendition: EbookRendition;
}
export interface EbookModel {
  title: string;
  author: string;
  chapters: EbookChapter[];
  publication: EbookPackage;
}
interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}
function unsafeResourceCharacters(value: string) {
  return (
    value.includes("\\") || Array.from(value).some((character) => character.charCodeAt(0) < 32)
  );
}
async function parseXml(source: string, activity: LayoutActivity = {}): Promise<XmlNode> {
  requireLayoutActive(activity);
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(source))
    refuse("EPUB_XML_ENTITY", "EPUB XML declarations and entities cannot be previewed.");
  const { Parser } = await import("htmlparser2");
  requireLayoutActive(activity);
  const root: XmlNode = { name: "root", attrs: {}, children: [], text: "" },
    stack = [root];
  let count = 0;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (++count > EBOOK_LIMITS.nodes || stack.length > EBOOK_LIMITS.depth)
          refuse("EPUB_XML_LIMIT", "The EPUB structure exceeds the preview limit.");
        const node = { name: name.split(":").at(-1)!, attrs, children: [], text: "" };
        stack.at(-1)!.children.push(node);
        stack.push(node);
      },
      ontext(text) {
        stack.at(-1)!.text += text;
      },
      onclosetag(name, implied) {
        // htmlparser2 is forgiving at EOF/mismatched XML. Permit only a real close or explicit '/>'.
        if (
          implied &&
          !source
            .slice(parser.startIndex, parser.endIndex + 1)
            .trimEnd()
            .endsWith("/>")
        )
          refuse("EPUB_XML_INVALID", "The EPUB XML is incomplete or malformed.");
        if (stack.length > 1) {
          if (stack.at(-1)!.name !== name.split(":").at(-1))
            refuse("EPUB_XML_INVALID", "The EPUB XML tags are inconsistent.");
          stack.pop();
        }
      },
      onerror() {
        refuse("EPUB_XML_INVALID", "The EPUB XML is malformed.");
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(source);
  if (stack.length !== 1) refuse("EPUB_XML_INVALID", "The EPUB XML is incomplete.");
  return root;
}
function descendants(node: XmlNode, name: string): XmlNode[] {
  return node.children.flatMap((child) => [
    ...(child.name === name ? [child] : []),
    ...descendants(child, name),
  ]);
}
function resolvePath(base: string, href: string): string {
  if (
    !href ||
    /^[a-z][a-z\d+.-]*:/i.test(href) ||
    href.startsWith("/") ||
    unsafeResourceCharacters(href)
  )
    refuse("EPUB_RESOURCE_PATH", "The EPUB references an unsafe or external resource.");
  let decoded: string;
  try {
    decoded = decodeURIComponent(href.split("#")[0]);
  } catch {
    return refuse("EPUB_RESOURCE_PATH", "The EPUB resource path is malformed.");
  }
  if (
    decoded.startsWith("/") ||
    /^[a-z][a-z\d+.-]*:/i.test(decoded) ||
    unsafeResourceCharacters(decoded)
  )
    refuse("EPUB_RESOURCE_PATH", "The EPUB references an unsafe or external resource.");
  const parts = base.split("/").slice(0, -1);
  for (const part of decoded.split("/")) {
    if (part === "..") {
      if (!parts.length) refuse("EPUB_RESOURCE_PATH", "The EPUB resource escapes its archive.");
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return safeArchivePath(parts.join("/"));
}
async function memberText(
  member: ArchiveMember | undefined,
  limit: number,
  activity: LayoutActivity = {},
) {
  requireLayoutActive(activity);
  if (!member || member.directory)
    refuse("EPUB_MEMBER_MISSING", "A required EPUB member is missing.");
  if (member.size > limit) refuse("EPUB_MEMBER_LIMIT", "An EPUB member exceeds the preview limit.");
  const bytes = await member.read();
  requireLayoutActive(activity);
  return decodeArchiveText(bytes, limit);
}
export async function readEbookChapter(
  source: string,
  activity: LayoutActivity = {},
): Promise<EbookBlock[]> {
  requireLayoutActive(activity);
  if (source.length > EBOOK_LIMITS.chapter)
    refuse("EPUB_MEMBER_LIMIT", "This chapter exceeds the preview limit.");
  // EPUB XHTML may use a standard external doctype. It is never resolved. Entity declarations are refused.
  if (/<!\s*ENTITY|<!DOCTYPE[^>]*\[/i.test(source))
    refuse("EPUB_XML_ENTITY", "EPUB entity declarations cannot be previewed.");
  const { Parser } = await import("htmlparser2");
  const blocks: EbookBlock[] = [];
  let text = "",
    kind: EbookBlock["kind"] = "paragraph",
    depth = 0,
    nodes = 0,
    total = 0,
    hidden = 0;
  const skip = new Set([
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "svg",
    "math",
    "form",
    "head",
    "audio",
    "video",
    "canvas",
    "template",
  ]);
  const blockTags = new Set([
    "p",
    "div",
    "section",
    "article",
    "blockquote",
    "li",
    "pre",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "tr",
  ]);
  function flush() {
    const value = kind === "pre" ? text.trim() : text.replace(/\s+/g, " ").trim();
    if (value) {
      if (blocks.length >= EBOOK_LIMITS.blocks)
        refuse("EPUB_BLOCK_LIMIT", "This chapter has too many text blocks.");
      blocks.push({ kind, text: value });
    }
    text = "";
  }
  const parser = new Parser(
    {
      onopentag(name) {
        if (++depth > EBOOK_LIMITS.depth || ++nodes > EBOOK_LIMITS.nodes)
          refuse("EPUB_CHAPTER_STRUCTURE", "This chapter exceeds the structure preview limit.");
        if (hidden || skip.has(name)) {
          hidden++;
          return;
        }
        if (blockTags.has(name)) {
          flush();
          kind = "paragraph";
          if (/^h[1-6]$/.test(name)) kind = "heading";
          else if (name === "li") kind = "list";
          else if (name === "pre") kind = "pre";
        }
        if (name === "br") text += "\n";
        if (name === "td" || name === "th") text += " | ";
      },
      ontext(value) {
        if (!hidden) {
          total += value.length;
          if (total > EBOOK_LIMITS.text)
            refuse("EPUB_TEXT_LIMIT", "This chapter exceeds the text preview limit.");
          text += value;
        }
      },
      onclosetag(name) {
        depth--;
        if (hidden) {
          hidden--;
          return;
        }
        if (blockTags.has(name)) {
          flush();
          kind = "paragraph";
        }
      },
    },
    { decodeEntities: true },
  );
  parser.end(source);
  flush();
  if (!blocks.length)
    refuse(
      "EPUB_EMPTY_CHAPTER",
      "This chapter has no readable text. Images and interactive content are not rendered.",
    );
  return blocks;
}
const OBFUSCATION_ALGORITHMS: Record<string, FontObfuscation> = {
  "http://www.idpf.org/2008/embedding": "idpf",
  "http://ns.adobe.com/pdf/enc#RC": "adobe",
};
/**
 * Font obfuscation is not encryption of content, so a publication that only obfuscates fonts is
 * still readable. Any other algorithm (DRM), or an unreadable declaration, stays refused.
 */
async function readObfuscation(
  members: Map<string, ArchiveMember>,
  activity: LayoutActivity = {},
): Promise<Map<string, FontObfuscation>> {
  const declared = new Map<string, FontObfuscation>();
  const member = members.get("META-INF/encryption.xml");
  if (!member) return declared;
  const fail = () => refuse("EPUB_ENCRYPTED", "Encrypted EPUB resources cannot be previewed.");
  let root: XmlNode;
  try {
    root = await parseXml(await memberText(member, EBOOK_LIMITS.xml, activity), activity);
  } catch (error) {
    if (isLayoutCancellation(error)) throw error;
    return fail();
  }
  const entries = descendants(root, "EncryptedData");
  if (!entries.length) fail();
  for (const entry of entries) {
    const algorithm =
      OBFUSCATION_ALGORITHMS[descendants(entry, "EncryptionMethod")[0]?.attrs.Algorithm ?? ""];
    const uri = descendants(entry, "CipherReference")[0]?.attrs.URI;
    if (!algorithm || !uri) fail();
    // Compressed-then-obfuscated fonts are not unscrambled; they stay unreadable bytes and are dropped later.
    if (descendants(entry, "Compression").some((c) => c.attrs.Method === "8")) continue;
    try {
      declared.set(safeArchivePath(decodeURIComponent(uri)), algorithm);
    } catch {
      fail();
    }
  }
  return declared;
}
function manifestResources(
  items: Iterable<XmlNode>,
  packagePath: string,
  members: Map<string, ArchiveMember>,
  obfuscated: Map<string, FontObfuscation>,
): Map<string, EbookResource> {
  const resources = new Map<string, EbookResource>();
  for (const item of items) {
    let path: string;
    try {
      path = resolvePath(packagePath, item.attrs.href);
    } catch {
      continue;
    }
    const member = members.get(path);
    if (!member || member.directory || !item.attrs["media-type"]) continue;
    resources.set(path, {
      path,
      mediaType: item.attrs["media-type"].toLowerCase(),
      size: member.size,
      ...(obfuscated.has(path) ? { obfuscation: obfuscated.get(path) } : {}),
      read: () => member.read(),
    });
  }
  return resources;
}
function packageRendition(metadata: XmlNode): EbookRendition {
  const value = descendants(metadata, "meta").find((m) => m.attrs.property === "rendition:layout");
  return value?.text.trim() === "pre-paginated" ? "pre-paginated" : "reflowable";
}
function itemRendition(properties: string | undefined, fallback: EbookRendition): EbookRendition {
  const tokens = (properties ?? "").split(/\s+/);
  if (tokens.includes("rendition:layout-pre-paginated")) return "pre-paginated";
  if (tokens.includes("rendition:layout-reflowable")) return "reflowable";
  return fallback;
}
const CHAPTER_TYPES = new Set(["application/xhtml+xml", "text/html", "image/svg+xml"]);
export async function openEbook(
  bytes: Uint8Array,
  activity: LayoutActivity = {},
): Promise<EbookModel> {
  requireLayoutActive(activity);
  try {
    const archive = await openZip(bytes),
      members = new Map(archive.members.map((m) => [m.path, m]));
    requireLayoutActive(activity);
    if ((await memberText(members.get("mimetype"), 64, activity)).trim() !== "application/epub+zip")
      refuse("EPUB_MIMETYPE", "This archive is not an EPUB publication.");
    requireLayoutActive(activity);
    const obfuscated = await readObfuscation(members, activity);
    requireLayoutActive(activity);
    const container = await parseXml(
      await memberText(members.get("META-INF/container.xml"), EBOOK_LIMITS.xml, activity),
      activity,
    );
    requireLayoutActive(activity);
    const rootfile = descendants(container, "rootfile").find(
      (n) => n.attrs["media-type"] === "application/oebps-package+xml",
    );
    if (!rootfile) refuse("EPUB_PACKAGE_MISSING", "The EPUB package document is missing.");
    const packagePath = safeArchivePath(rootfile.attrs["full-path"] || "");
    const pkg = await parseXml(
      await memberText(members.get(packagePath), EBOOK_LIMITS.xml, activity),
      activity,
    );
    requireLayoutActive(activity);
    const packages = descendants(pkg, "package");
    if (packages.length !== 1)
      refuse("EPUB_PACKAGE_INVALID", "The EPUB package structure is malformed.");
    const metadata = descendants(packages[0], "metadata")[0],
      manifest = descendants(packages[0], "manifest")[0],
      spine = descendants(packages[0], "spine")[0];
    if (!metadata || !manifest || !spine)
      refuse("EPUB_PACKAGE_INVALID", "The EPUB metadata, manifest or spine is missing.");
    const items = new Map<string, XmlNode>();
    for (const item of manifest.children.filter((n) => n.name === "item")) {
      if (!item.attrs.id || items.has(item.attrs.id))
        refuse("EPUB_MANIFEST_INVALID", "The EPUB manifest identifiers are invalid.");
      items.set(item.attrs.id, item);
    }
    const refs = spine.children.filter((n) => n.name === "itemref");
    if (!refs.length || refs.length > EBOOK_LIMITS.chapters)
      refuse("EPUB_SPINE_LIMIT", "The EPUB spine is empty or exceeds the chapter limit.");
    const rendition = packageRendition(metadata);
    const chapters: EbookChapter[] = refs.map((ref, index) => {
      const item = items.get(ref.attrs.idref);
      if (!item) refuse("EPUB_SPINE_INVALID", "A spine chapter is missing from the EPUB manifest.");
      if (!CHAPTER_TYPES.has(item.attrs["media-type"]))
        refuse(
          "EPUB_CHAPTER_TYPE",
          "This EPUB contains spine content that cannot be reflowed as readable text.",
        );
      const path = resolvePath(packagePath, item.attrs.href),
        member = members.get(path);
      if (!member) refuse("EPUB_MEMBER_MISSING", "An EPUB spine chapter is missing.");
      const mediaType = item.attrs["media-type"];
      const source = () => memberText(member, EBOOK_LIMITS.chapter);
      return {
        id: `${index}:${item.attrs.id}`,
        path,
        label: `Chapter ${index + 1}`,
        mediaType,
        rendition: itemRendition(ref.attrs.properties, rendition),
        // An SVG content document has no reflowable text; its picture shows in Layout.
        read: async () =>
          mediaType === "image/svg+xml"
            ? refuse(
                "EPUB_EMPTY_CHAPTER",
                "This chapter is a picture with no readable text. Use Layout to see it.",
              )
            : readEbookChapter(await source()),
        source,
      };
    });
    requireLayoutActive(activity);
    const resources = manifestResources(items.values(), packagePath, members, obfuscated);
    const uniqueId = packages[0].attrs["unique-identifier"];
    const identifier =
      descendants(metadata, "identifier")
        .find((n) => n.attrs.id === uniqueId)
        ?.text.trim() ?? "";
    return {
      title: descendants(metadata, "title")[0]?.text.trim() || "Untitled book",
      author: descendants(metadata, "creator")
        .map((n) => n.text.trim())
        .filter(Boolean)
        .join(", "),
      chapters,
      publication: {
        resource: (path) => resources.get(path),
        resolve(base, href) {
          try {
            return resolvePath(base, href);
          } catch {
            return undefined;
          }
        },
        identifier,
        rendition,
      },
    };
  } catch (error) {
    return ebookFailure(error);
  }
}
function ebookFailure(error: unknown): never {
  if (isLayoutCancellation(error) || error instanceof ArchiveError) throw error;
  return refuse("EPUB_MALFORMED", "The EPUB publication is malformed.");
}
