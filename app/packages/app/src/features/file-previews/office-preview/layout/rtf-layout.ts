import { Buffer } from "buffer";
import { OfficeReadError, OFFICE_LIMITS } from "../model";
import { RtfReader } from "../rtf-reader";
import { decodeSingleByte } from "../text-codecs";
import { rtfTokens, type RtfToken } from "./rtf-tokens";
import {
  applyRtfFormatting,
  defaultRtfFormatting,
  escapeRtfHtml,
  rtfCharacterCss,
  rtfParagraphCss,
  rtfNumber,
  type RtfFormatting,
} from "./rtf-style";
import { rasterPixels, rasterMime } from "./image-budget";

interface Picture {
  kind?: string;
  width: number;
  height: number;
  hex: string;
  binary?: Uint8Array;
}
interface State {
  destination: "body" | "font" | "colors" | "picture" | "skip";
  format: RtfFormatting;
  uc: number;
  fallback: number;
  star: boolean;
  fontName: string;
  picture?: Picture;
}
const opaque = new Set([
  "stylesheet",
  "info",
  "object",
  "fldinst",
  "filetbl",
  "listtable",
  "listoverridetable",
  "datafield",
  "xmlopen",
  "xmlattrname",
  "xmlattrvalue",
  "header",
  "footer",
  "fontemb",
  "htmltag",
]);
const replacements: Record<string, string> = {
  line: "\n",
  tab: "\t",
  bullet: "\u2022",
  emdash: "\u2014",
  endash: "\u2013",
  lquote: "\u2018",
  rquote: "\u2019",
  ldblquote: "\u201c",
  rdblquote: "\u201d",
};
class RtfLayout {
  private readonly stack: State[] = [];
  private state: State = {
    destination: "body",
    format: defaultRtfFormatting(),
    uc: 1,
    fallback: 0,
    star: false,
    fontName: "",
  };
  private readonly fonts = new Map<number, string>();
  private defaultFont = 0;
  private readonly colors: string[] = [];
  private rgb = [0, 0, 0];
  private explicitColor = false;
  private spans: string[] = [];
  private blocks: string[] = [];
  private pages: string[] = [];
  private html = 0;
  private images = 0;
  private pixels = 0;
  private characters = 0;
  private paragraphs = 0;
  private partial = 0;
  private readonly paper: Record<string, number> = {
    paperw: 12240,
    paperh: 15840,
    margl: 1440,
    margr: 1440,
    margt: 1440,
    margb: 1440,
  };
  private emit(value: string) {
    if ((this.html += value.length) > 24 * 1024 * 1024) throw new OfficeReadError("OFFICE_LIMIT");
    this.spans.push(value);
  }
  private text(value: string) {
    if (this.state.fallback) {
      const skip = Math.min(this.state.fallback, value.length);
      this.state.fallback -= skip;
      value = value.slice(skip);
    }
    if (this.state.destination === "font") {
      this.state.fontName += value;
      return;
    }
    if (this.state.destination === "picture") {
      this.state.picture!.hex += value.replace(/\s+/g, "");
      if (this.state.picture!.hex.length > OFFICE_LIMITS.memberBytes * 2)
        throw new OfficeReadError("OFFICE_LIMIT");
      return;
    }
    if (this.state.destination === "colors") {
      for (const character of value)
        if (character === ";") {
          this.colors.push(this.explicitColor ? `rgb(${this.rgb.join(",")})` : "");
          this.rgb = [0, 0, 0];
          this.explicitColor = false;
          if (this.colors.length > 1024) throw new OfficeReadError("OFFICE_LIMIT");
        }
      return;
    }
    if (this.state.destination !== "body" || !value) return;
    if ((this.characters += value.length) > OFFICE_LIMITS.text)
      throw new OfficeReadError("OFFICE_LIMIT");
    this.emit(
      `<span style="${escapeRtfHtml(rtfCharacterCss(this.state.format, this.fonts, this.colors))}">${escapeRtfHtml(value)}</span>`,
    );
  }
  private paragraph() {
    if (++this.paragraphs > OFFICE_LIMITS.blocks) throw new OfficeReadError("OFFICE_LIMIT");
    this.blocks.push(
      `<p style="${escapeRtfHtml(rtfParagraphCss(this.state.format))}">${this.spans.join("") || "<br>"}</p>`,
    );
    this.spans = [];
  }
  private page() {
    if (this.spans.length) this.paragraph();
    if (this.pages.length >= OFFICE_LIMITS.slides) throw new OfficeReadError("OFFICE_LIMIT");
    const width = this.paper.paperw / 15,
      height = this.paper.paperh / 15;
    if (width <= 0 || height <= 0 || width > 12000 || height > 12000)
      throw new OfficeReadError("OFFICE_LIMIT");
    this.pages.push(
      `<section class="docx rtf-page" data-rtf-flow="continuous" style="position:relative;background:white;box-sizing:border-box;width:${width}px;min-height:${height}px;padding:${this.paper.margt / 15}px ${this.paper.margr / 15}px ${this.paper.margb / 15}px ${this.paper.margl / 15}px">${this.blocks.join("")}</section>`,
    );
    this.blocks = [];
  }
  private image(picture: Picture) {
    if (!picture.kind || !["image/png", "image/jpeg"].includes(picture.kind)) {
      this.partial++;
      return;
    }
    if (!picture.binary && (!/^[a-f\d]*$/i.test(picture.hex) || picture.hex.length % 2))
      throw new OfficeReadError("OFFICE_INVALID");
    const bytes = picture.binary ?? Uint8Array.from(Buffer.from(picture.hex, "hex"));
    if (bytes.length > OFFICE_LIMITS.memberBytes) throw new OfficeReadError("OFFICE_LIMIT");
    const pixels = rasterPixels(bytes);
    if (pixels === null || rasterMime(bytes) !== picture.kind)
      throw new OfficeReadError("OFFICE_INVALID");
    if (++this.images > 100 || (this.pixels += pixels) > 32_000_000)
      throw new OfficeReadError("OFFICE_LIMIT");
    const dimensions: string[] = ["max-width:100%;object-fit:contain"];
    if (picture.width > 0) dimensions.push(`width:${picture.width / 15}px`);
    if (picture.height > 0) dimensions.push(`height:${picture.height / 15}px`);
    this.emit(
      `<img alt="" src="data:${picture.kind};base64,${Buffer.from(bytes).toString("base64")}" style="${dimensions.join(";")}">`,
    );
  }
  private close() {
    const old = this.state,
      parent = this.stack.pop();
    if (!parent) throw new OfficeReadError("OFFICE_INVALID");
    if (!this.stack.length && old.destination === "body" && this.spans.length) this.paragraph();
    if (old.destination === "font" && old.fontName.includes(";"))
      this.fonts.set(old.format.font, old.fontName.split(";")[0].trim());
    this.state = parent;
    this.state.fallback = 0;
    if (old.destination === "picture" && parent.destination !== "picture") this.image(old.picture!);
  }
  private destination(word: string): boolean {
    if (this.state.destination === "skip") return true;
    const destinations: Record<string, State["destination"]> = {
      fonttbl: "font",
      colortbl: "colors",
      pict: "picture",
    };
    if (destinations[word]) {
      this.state.destination = destinations[word];
      this.state.star = false;
      if (word === "pict") this.state.picture = { width: 0, height: 0, hex: "" };
      return true;
    }
    if (opaque.has(word) || this.state.star) {
      this.state.destination = "skip";
      this.partial += word === "object" || word === "header" || word === "footer" ? 1 : 0;
      return true;
    }
    return false;
  }
  private pictureControl(word: string, value: number | undefined) {
    const picture = this.state.picture!;
    if (word === "pngblip") picture.kind = "image/png";
    if (word === "jpegblip") picture.kind = "image/jpeg";
    if (word === "picwgoal") picture.width = rtfNumber(value, 0);
    if (word === "pichgoal") picture.height = rtfNumber(value, 0);
  }
  private characterControl(word: string, value: number | undefined): boolean {
    if (word === "deff" && this.state.destination === "body") {
      const font = rtfNumber(value, 0, 1024);
      if (font < 0) throw new OfficeReadError("OFFICE_INVALID");
      this.defaultFont = font;
      this.state.format.font = font;
      return true;
    }
    if (word === "uc") {
      this.state.uc = rtfNumber(value, 1, 16);
      return true;
    }
    if (word === "u") {
      this.text(String.fromCharCode(rtfNumber(value, 0, 65535) & 65535));
      this.state.fallback = this.state.uc;
      return true;
    }
    return applyRtfFormatting(word, value, this.state.format);
  }
  private control(word: string, value: number | undefined) {
    if (word === "*") {
      this.state.star = true;
      return;
    }
    if (this.destination(word) || this.state.destination === "skip") return;
    if (this.state.destination === "picture") {
      this.pictureControl(word, value);
      return;
    }
    const channel = ["red", "green", "blue"].indexOf(word);
    if (this.state.destination === "colors") {
      if (channel >= 0) {
        this.rgb[channel] = Math.min(255, Math.max(0, rtfNumber(value, 0, 255)));
        this.explicitColor = true;
      }
      return;
    }
    if (this.characterControl(word, value)) return;
    if (this.state.destination !== "body") return;
    if (word in this.paper) {
      this.paper[word] = rtfNumber(value, this.paper[word]);
      return;
    }
    if (word === "par") {
      this.paragraph();
      return;
    }
    if (word === "page") {
      this.page();
      return;
    }
    if (word === "plain") {
      const paragraph = this.state.format;
      this.state.format = {
        ...defaultRtfFormatting(this.defaultFont),
        align: paragraph.align,
        before: paragraph.before,
        after: paragraph.after,
        left: paragraph.left,
        right: paragraph.right,
        first: paragraph.first,
      };
      return;
    }
    if (word === "pard") {
      Object.assign(this.state.format, {
        align: "left",
        before: 0,
        after: 0,
        left: 0,
        right: 0,
        first: 0,
      });
      return;
    }
    if (["cell", "row", "trowd", "shp", "footnote"].includes(word)) this.partial++;
    if (word === "cell") this.text("\t");
    else if (word === "row") this.paragraph();
    else if (replacements[word]) this.text(replacements[word]);
  }
  private token(token: RtfToken) {
    if (token.kind === "open") {
      this.stack.push(this.state);
      this.state = {
        ...this.state,
        format: { ...this.state.format },
        fontName: "",
        star: false,
        fallback: 0,
      };
      return;
    }
    if (token.kind === "close") {
      this.close();
      return;
    }
    if (token.kind === "control") this.control(token.word, token.value);
    else if (token.kind === "text") this.text(token.value);
    else if (token.kind === "binary" && this.state.destination === "picture")
      this.state.picture!.binary = token.bytes;
  }
  read(bytes: Uint8Array) {
    if (bytes.length > OFFICE_LIMITS.compressedBytes) throw new OfficeReadError("OFFICE_LIMIT");
    // Reuse the existing semantic/Unicode/encryption bounds before introducing presentation.
    new RtfReader(decodeSingleByte(bytes)).read();
    for (const token of rtfTokens(bytes)) this.token(token);
    if (this.spans.length || this.blocks.length || !this.pages.length) this.page();
    return {
      body: this.pages.join(""),
      width: this.paper.paperw / 15 + 32,
      pages: this.pages.length,
      partial: this.partial,
    };
  }
}
export const renderRtfLayout = (bytes: Uint8Array) => new RtfLayout().read(bytes);
