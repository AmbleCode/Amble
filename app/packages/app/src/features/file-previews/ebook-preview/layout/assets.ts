import { Buffer } from "buffer";
import type { EbookPackage, EbookResource } from "../model";
import {
  guardRaster,
  newXmlBudget,
  parseSvgDocument,
  sniffRaster,
  type GuardFailure,
} from "./guards";
import { LAYOUT_LIMITS } from "./limits";
import { deobfuscateFont } from "./obfuscation";
import { bump, EXTERNAL, prepareSvgTree, serializeSvg, type Counter } from "./svg";
import type { XmlNode } from "./xml-tree";
import { requireLayoutActive, isLayoutCancellation, type LayoutActivity } from "./activity";

export type AssetKind = "image" | "font" | "audio" | "video";
export type AssetDenial = "missing" | "type" | "limit" | "invalid" | "unsupported";

interface Prepared {
  url: string;
  bytes: number;
  pixels: number;
  size?: { width: number; height: number };
}
type Outcome = { ok: true; asset: Prepared } | { ok: false; reason: AssetDenial };

const FONT_TYPES =
  /^(?:font\/[\w.+-]+|application\/(?:font-[\w-]+|x-font-[\w-]+|vnd\.ms-opentype|x-truetype-font))$/;
const AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/aac",
  "audio/ogg",
  "audio/opus",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/flac",
]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/ogg"]);

const MEDIA_LIMIT = { audio: LAYOUT_LIMITS.media, video: LAYOUT_LIMITS.media } as const;

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** The font container named by the file's own signature (never by its extension). */
export function sniffFont(
  bytes: Uint8Array,
): "font/woff2" | "font/woff" | "font/otf" | "font/ttf" | undefined {
  if (bytes.length < 12) return undefined;
  const tag = ascii(bytes, 0, 4);
  if (tag === "wOF2") return "font/woff2";
  if (tag === "wOFF") return "font/woff";
  if (tag === "OTTO") return "font/otf";
  if (
    tag === "true" ||
    tag === "ttcf" ||
    (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)
  )
    return "font/ttf";
  return undefined;
}

const dataUrl = (mime: string, bytes: Uint8Array) =>
  `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const failure = (reason: AssetDenial): Outcome => ({ ok: false, reason });
const mapGuard = (reason: GuardFailure): AssetDenial => (reason === "limit" ? "limit" : reason);

/**
 * Prepared (validated, encoded) package assets shared across chapter renders of one publication.
 * Bounded by bytes; the least recently used entries leave first and are simply re-read on demand.
 */
export class AssetCache {
  private readonly entries = new Map<string, Outcome>();
  private bytes = 0;
  get(key: string): Outcome | undefined {
    const hit = this.entries.get(key);
    if (hit) {
      this.entries.delete(key);
      this.entries.set(key, hit);
    }
    return hit;
  }
  set(key: string, value: Outcome) {
    const previous = this.entries.get(key);
    this.bytes -= previous?.ok ? previous.asset.url.length : 0;
    this.entries.delete(key);
    this.entries.set(key, value);
    this.bytes += value.ok ? value.asset.url.length : 0;
    for (const [oldest, entry] of this.entries) {
      if (this.bytes <= LAYOUT_LIMITS.cache.bytes || oldest === key) break;
      this.entries.delete(oldest);
      this.bytes -= entry.ok ? entry.asset.url.length : 0;
    }
  }
  clear() {
    this.entries.clear();
    this.bytes = 0;
  }
}

interface Budget {
  count: Record<AssetKind, number>;
  bytes: Record<AssetKind, number>;
  total: number;
  pixels: number;
}

/**
 * Collects the assets one chapter asks for, then admits them in request order under strict
 * per-member, per-kind, aggregate and pixel limits. Everything comes from manifest members of the
 * opened package; nothing is fetched. Denials are recorded by kind and reason.
 */
export class AssetBroker {
  /** Denials by `<kind>-<reason>`, for reporting what is not shown. */
  readonly denied: Counter = {};
  private readonly refused = new Set<string>();
  private readonly wanted = new Map<string, { path: string; kind: AssetKind }>();
  private readonly ready = new Map<string, Prepared>();
  private readonly budget: Budget = {
    count: { image: 0, font: 0, audio: 0, video: 0 },
    bytes: { image: 0, font: 0, audio: 0, video: 0 },
    total: 0,
    pixels: 0,
  };

  constructor(
    private readonly publication: EbookPackage,
    private readonly cache: AssetCache = new AssetCache(),
    private readonly activity: LayoutActivity = {},
  ) {}

  /** Record that this chapter would like the asset (a resolved archive path). */
  want(path: string, kind: AssetKind) {
    const key = `${kind}:${path}`;
    if (!this.wanted.has(key)) this.wanted.set(key, { path, kind });
  }

  get(path: string, kind: AssetKind): string | undefined {
    return this.ready.get(`${kind}:${path}`)?.url;
  }
  imageSize(path: string) {
    return this.ready.get(`image:${path}`)?.size;
  }
  reservePixels(pixels: number): boolean {
    if (
      !Number.isFinite(pixels) ||
      pixels < 0 ||
      pixels > LAYOUT_LIMITS.images.totalPixels - this.budget.pixels
    )
      return false;
    this.budget.pixels += pixels;
    return true;
  }

  /** Admit everything requested so far; later `want`s need another call. */
  async prepare(): Promise<void> {
    requireLayoutActive(this.activity);
    for (const [key, { path, kind }] of this.wanted) {
      if (this.ready.has(key) || this.refused.has(key)) continue;
      const limits = this.limitsFor(kind);
      const resource = this.publication.resource(path);
      if (
        resource &&
        (this.budget.count[kind] >= limits.count ||
          resource.size > limits.total - this.budget.bytes[kind] ||
          resource.size > LAYOUT_LIMITS.assetsTotal - this.budget.total)
      ) {
        this.deny(key, kind, "limit");
        continue;
      }
      const outcome = await this.load(path, kind);
      requireLayoutActive(this.activity);
      if (outcome.ok) this.admit(key, kind, outcome.asset);
      else this.deny(key, kind, outcome.reason);
    }
  }

  private deny(key: string, kind: AssetKind, reason: AssetDenial) {
    this.refused.add(key);
    bump(this.denied, `${kind}-${reason}`);
  }

  private admit(key: string, kind: AssetKind, asset: Prepared) {
    const limits = this.limitsFor(kind);
    const over =
      this.budget.count[kind] + 1 > limits.count ||
      this.budget.bytes[kind] + asset.bytes > limits.total ||
      this.budget.total + asset.bytes > LAYOUT_LIMITS.assetsTotal ||
      this.budget.pixels + asset.pixels > LAYOUT_LIMITS.images.totalPixels;
    if (over) return this.deny(key, kind, "limit");
    this.budget.count[kind] += 1;
    this.budget.bytes[kind] += asset.bytes;
    this.budget.total += asset.bytes;
    this.budget.pixels += asset.pixels;
    this.ready.set(key, asset);
  }

  private limitsFor(kind: AssetKind) {
    if (kind === "image")
      return {
        count: LAYOUT_LIMITS.images.count,
        total: LAYOUT_LIMITS.images.total,
        member: LAYOUT_LIMITS.images.member,
      };
    if (kind === "font") return LAYOUT_LIMITS.fonts;
    return {
      count: MEDIA_LIMIT[kind].count,
      total: MEDIA_LIMIT[kind].total,
      member: MEDIA_LIMIT[kind].member,
    };
  }

  private async load(path: string, kind: AssetKind): Promise<Outcome> {
    requireLayoutActive(this.activity);
    const key = `${kind}:${path}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const outcome = await this.read(path, kind);
    requireLayoutActive(this.activity);
    // Missing members are cheap to rediscover; everything else is worth keeping.
    if (outcome.ok || outcome.reason !== "missing") this.cache.set(key, outcome);
    return outcome;
  }

  private async read(path: string, kind: AssetKind): Promise<Outcome> {
    const resource = this.publication.resource(path);
    if (!resource) return failure("missing");
    const limit = this.limitsFor(kind).member;
    if (resource.size > limit) return failure("limit");
    try {
      if (kind === "image") return await this.image(resource);
      if (kind === "font") return await this.font(resource);
      return await this.media(resource, kind);
    } catch (error) {
      if (isLayoutCancellation(error)) throw error;
      return failure("invalid");
    }
  }

  private async bytesOf(resource: EbookResource, limit: number): Promise<Uint8Array | undefined> {
    const bytes = await resource.read();
    requireLayoutActive(this.activity);
    return bytes.length > limit ? undefined : bytes;
  }

  private async image(resource: EbookResource): Promise<Outcome> {
    if (resource.mediaType === "image/svg+xml") return this.svgImage(resource);
    if (!resource.mediaType.startsWith("image/")) return failure("type");
    const bytes = await this.bytesOf(resource, LAYOUT_LIMITS.images.member);
    if (!bytes) return failure("limit");
    const mime = sniffRaster(bytes);
    if (!mime) return failure("unsupported");
    if (mime !== resource.mediaType) return failure("type");
    return this.raster(bytes, mime);
  }

  private raster(bytes: Uint8Array, mime: string): Outcome {
    const guarded = guardRaster(bytes);
    if (!guarded.ok) return failure(mapGuard(guarded.reason));
    if (guarded.pixels > LAYOUT_LIMITS.images.animatedPixels) return failure("limit");
    return {
      ok: true,
      asset: { url: dataUrl(mime, bytes), bytes: bytes.length, pixels: guarded.pixels },
    };
  }

  /** A standalone SVG file, reduced to the shared safe subset with its raster images embedded. */
  private async svgImage(resource: EbookResource): Promise<Outcome> {
    const bytes = await this.bytesOf(resource, LAYOUT_LIMITS.svg.member);
    if (!bytes) return failure("limit");
    const tree = await parseSvgDocument(bytes, newXmlBudget());
    requireLayoutActive(this.activity);
    if (typeof tree === "string") return failure(mapGuard(tree));
    const root = (tree as XmlNode).children.find((node) => node.name.split(":").at(-1) === "svg");
    if (!root) return failure("invalid");
    const nested = await this.nestedImages(root, resource.path);
    requireLayoutActive(this.activity);
    const losses: Counter = {};
    prepareSvgTree(root, { image: (href) => nested.get(href)?.url }, losses);
    const rendered = serializeSvg(root, losses);
    if (!rendered.ok) return failure(mapGuard(rendered.reason));
    const markup = /^<svg[^>]*\sxmlns\s*=/.test(rendered.markup)
      ? rendered.markup
      : rendered.markup.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
    const encoded = new TextEncoder().encode(markup);
    return {
      ok: true,
      asset: {
        url: dataUrl("image/svg+xml", encoded),
        bytes: encoded.length + nestedBytes(nested),
        pixels: rendered.pixels,
        size: rendered.size,
      },
    };
  }

  private async nestedImages(root: XmlNode, base: string): Promise<Map<string, Prepared>> {
    const found = new Map<string, Prepared>();
    const hrefs: string[] = [];
    const visit = (node: XmlNode) => {
      for (const key of ["href", "xlink:href"]) {
        const value = node.attributes[key];
        if (node.name.split(":").at(-1) === "image" && value && !EXTERNAL.test(value))
          hrefs.push(value);
      }
      node.children.forEach(visit);
    };
    visit(root);
    let totalBytes = 0;
    let totalPixels = 0;
    for (const href of new Set(hrefs).values()) {
      requireLayoutActive(this.activity);
      if (found.size >= LAYOUT_LIMITS.svg.nestedImages) break;
      const path = this.publication.resolve(base, href);
      const resource = path ? this.publication.resource(path) : undefined;
      if (
        !resource ||
        resource.mediaType === "image/svg+xml" ||
        !resource.mediaType.startsWith("image/")
      )
        continue;
      if (resource.size > LAYOUT_LIMITS.images.member) continue;
      if (resource.size > LAYOUT_LIMITS.images.total - totalBytes) continue;
      const bytes = await this.bytesOf(resource, LAYOUT_LIMITS.images.member);
      const mime = bytes && sniffRaster(bytes);
      if (mime !== resource.mediaType) continue;
      const outcome = bytes && mime ? this.raster(bytes, mime) : undefined;
      if (outcome?.ok && outcome.asset.pixels <= LAYOUT_LIMITS.images.totalPixels - totalPixels) {
        found.set(href, outcome.asset);
        totalBytes += outcome.asset.bytes;
        totalPixels += outcome.asset.pixels;
      }
    }
    return found;
  }

  private async font(resource: EbookResource): Promise<Outcome> {
    if (!FONT_TYPES.test(resource.mediaType)) return failure("type");
    let bytes = await this.bytesOf(resource, LAYOUT_LIMITS.fonts.member);
    if (!bytes) return failure("limit");
    if (resource.obfuscation) {
      bytes = deobfuscateFont(bytes, resource.obfuscation, this.publication.identifier);
      if (!bytes) return failure("unsupported");
    }
    const mime = sniffFont(bytes);
    if (!mime) return failure("unsupported");
    return { ok: true, asset: { url: dataUrl(mime, bytes), bytes: bytes.length, pixels: 0 } };
  }

  private async media(resource: EbookResource, kind: "audio" | "video"): Promise<Outcome> {
    const allowed = kind === "audio" ? AUDIO_TYPES : VIDEO_TYPES;
    if (!allowed.has(resource.mediaType)) return failure("type");
    const bytes = await this.bytesOf(resource, MEDIA_LIMIT[kind].member);
    if (!bytes) return failure("limit");
    return {
      ok: true,
      asset: { url: dataUrl(resource.mediaType, bytes), bytes: bytes.length, pixels: 0 },
    };
  }
}

const nestedBytes = (nested: Map<string, Prepared>) =>
  [...nested.values()].reduce((sum, item) => sum + item.bytes, 0);
