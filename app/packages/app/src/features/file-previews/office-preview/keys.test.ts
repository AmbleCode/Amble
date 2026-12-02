import { describe, expect, it } from "vitest";
import { officeKeyEffect, type OfficeKeyState } from "./keys";

const slides: OfficeKeyState = {
  presentation: true,
  slide: 1,
  slides: 3,
  part: 0,
  parts: 1,
  findOpen: false,
};
const document: OfficeKeyState = { ...slides, presentation: false, slides: 1, slide: 0 };

describe("officeKeyEffect", () => {
  it("opens find from anywhere and closes it only while open", () => {
    expect(officeKeyEffect("find", slides)).toEqual({ type: "open-find" });
    expect(officeKeyEffect("close", slides)).toBeNull();
    expect(officeKeyEffect("close", { ...slides, findOpen: true })).toEqual({ type: "close-find" });
  });

  it("moves between slides and stops at the ends", () => {
    expect(officeKeyEffect("next-unit", slides)).toEqual({ type: "slide", index: 2 });
    expect(officeKeyEffect("previous-unit", slides)).toEqual({ type: "slide", index: 0 });
    expect(officeKeyEffect("first-unit", slides)).toEqual({ type: "slide", index: 0 });
    expect(officeKeyEffect("last-unit", slides)).toEqual({ type: "slide", index: 2 });
    expect(officeKeyEffect("next-unit", { ...slides, slide: 2 })).toBeNull();
    expect(officeKeyEffect("previous-unit", { ...slides, slide: 0 })).toBeNull();
    expect(officeKeyEffect("last-unit", { ...slides, slide: 2 })).toBeNull();
  });

  it("leaves unit keys to the browser in a document", () => {
    for (const key of ["previous-unit", "next-unit", "first-unit", "last-unit"] as const)
      expect(officeKeyEffect(key, document)).toBeNull();
  });

  it("pages between parts only when there is more than one", () => {
    expect(officeKeyEffect("next-page", document)).toBeNull();
    const parts = { ...document, parts: 3, part: 1 };
    expect(officeKeyEffect("next-page", parts)).toEqual({ type: "part", index: 2 });
    expect(officeKeyEffect("previous-page", parts)).toEqual({ type: "part", index: 0 });
    expect(officeKeyEffect("previous-page", { ...parts, part: 0 })).toBeNull();
    expect(officeKeyEffect("next-page", { ...parts, part: 2 })).toBeNull();
  });
});
