import { legacyInvalid, legacyRange, legacyView, type LegacyBudget } from "./legacy-container";
import { OfficeReadError } from "../model";
export interface LegacyProperties {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  hidden?: boolean;
  deleted?: boolean;
  fieldHidden?: boolean;
  underline?: boolean;
  halfPoints?: number;
  font?: number;
  color?: string;
  picture?: number;
  align?: "left" | "center" | "right" | "justify";
  left?: number;
  right?: number;
  first?: number;
  before?: number;
  after?: number;
  pageBreak?: boolean;
  pageWidth?: number;
  pageHeight?: number;
  marginLeft?: number;
  marginRight?: number;
  marginTop?: number;
  marginBottom?: number;
}
const sizes = [1, 1, 2, 4, 2, 2, 0, 3];
const toggles: Record<number, "bold" | "italic" | "strike" | "hidden" | "deleted" | "fieldHidden"> =
  {
    0x0835: "bold",
    0x0836: "italic",
    0x0837: "strike",
    0x083c: "hidden",
    0x0800: "deleted",
    0x0802: "fieldHidden",
  };
const distances: Record<number, keyof LegacyProperties> = {
  0x840f: "left",
  0x840e: "right",
  0x8411: "first",
  0xa413: "before",
  0xa414: "after",
  0xb01f: "pageWidth",
  0xb020: "pageHeight",
  0xb021: "marginLeft",
  0xb022: "marginRight",
  0x9023: "marginTop",
  0x9024: "marginBottom",
};
function apply(
  code: number,
  bytes: Uint8Array,
  properties: LegacyProperties,
  budget: LegacyBudget,
) {
  const view = legacyView(bytes),
    toggle = toggles[code],
    distance = distances[code];
  if (toggle) {
    if (bytes[0] > 1) {
      if (["hidden", "deleted", "fieldHidden"].includes(toggle))
        throw new OfficeReadError("OFFICE_UNSUPPORTED");
      budget.unsupported("style-dependent-toggle");
      return;
    }
    properties[toggle] = bytes[0] === 1;
  } else if (distance) {
    const value = [0x840f, 0x840e, 0x8411, 0x9023, 0x9024].includes(code)
      ? view.getInt16(0, true)
      : view.getUint16(0, true);
    Object.assign(properties, { [distance]: value });
  } else if (code === 0x4a43) {
    const value = view.getUint16(0, true);
    if (value < 1 || value > 800) legacyInvalid();
    properties.halfPoints = value;
  } else if (code === 0x4a4f) properties.font = view.getUint16(0, true);
  else if (code === 0x2a3e) properties.underline = bytes[0] !== 0;
  else if (code === 0x2403 || code === 0x2461) {
    const value = ["left", "center", "right", "justify"] as const;
    if (bytes[0] < 4) properties.align = value[bytes[0]];
    else budget.unsupported("paragraph-alignment");
  } else if (code === 0x2407) properties.pageBreak = bytes[0] !== 0;
  else if (code === 0x6a03) properties.picture = view.getUint32(0, true);
  else if (code === 0x6870 && bytes[3] !== 255)
    properties.color = `#${[bytes[0], bytes[1], bytes[2]].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  else if (code !== 0x0855) budget.unsupported(`sprm-${code.toString(16)}`);
}
/** MS-DOC 2.2.5.1 / 2.6: direct PRLs with typed operand sizes, not guessed offsets. */
export function readSprms(bytes: Uint8Array, budget: LegacyBudget): LegacyProperties {
  const properties: LegacyProperties = {};
  for (let offset = 0; offset < bytes.length; ) {
    budget.record();
    const code = legacyView(legacyRange(bytes, offset, 2)).getUint16(0, true);
    offset += 2;
    let length = sizes[code >>> 13];
    if (code >>> 13 === 6) {
      // These two use exceptional length encodings. Do not misalign subsequent PRLs.
      if (code === 0xd608 || code === 0xc615) {
        budget.unsupported("variable-table-or-tab-properties");
        return properties;
      }
      length = legacyRange(bytes, offset++, 1)[0];
    }
    apply(code, legacyRange(bytes, offset, length), properties, budget);
    offset += length;
  }
  return properties;
}
