import { describe, expect, it } from "vitest";
import {
  buildElementDescriptor,
  describeElementDescriptor,
  elementPath,
  formatElementDescriptor,
  formatElementSelector,
  type ElementSelection,
} from "./descriptor";

function selection(overrides: Partial<ElementSelection> = {}): ElementSelection {
  return {
    url: "https://app.test/checkout",
    selector: "body > main > form > button:nth-of-type(2)",
    tag: "button",
    text: "  Place order  ",
    outerHTML: '<button class="btn primary">Place order</button>',
    computedStyles: { display: "inline-flex" },
    boundingRect: { x: 10.4, y: 20.6, width: 80.2, height: 30.5 },
    reactSource: null,
    parentChain: ["form", "main"],
    children: [],
    attributes: { class: "btn  primary", "data-testid": "submit" },
    ...overrides,
  };
}

describe("element descriptor", () => {
  it("captures tag, id, classes, path and a rounded bounding box", () => {
    const descriptor = buildElementDescriptor(
      selection({ attributes: { id: "submit", class: "btn primary" } }),
    );
    expect(descriptor).toEqual({
      tag: "button",
      id: "submit",
      classes: ["btn", "primary"],
      path: ["body", "main", "form", "button:nth-of-type(2)"],
      selector: "body > main > form > button:nth-of-type(2)",
      boundingBox: { x: 10, y: 21, width: 80, height: 31 },
      text: "Place order",
    });
  });

  it("falls back to an id encoded in the selector when attributes are absent", () => {
    const descriptor = buildElementDescriptor(
      selection({ selector: "#submit", attributes: undefined }),
    );
    expect(descriptor.id).toBe("submit");
    expect(descriptor.classes).toEqual([]);
    expect(descriptor.path).toEqual(["#submit"]);
  });

  it("truncates long element text", () => {
    const descriptor = buildElementDescriptor(selection({ text: "x".repeat(500) }));
    expect(descriptor.text).toHaveLength(200);
  });

  it("splits arbitrary selectors into path segments", () => {
    expect(elementPath("  #root > .card   > span  ")).toEqual(["#root", ".card", "span"]);
    expect(elementPath("")).toEqual([]);
  });
});

describe("element descriptor formatting", () => {
  const descriptor = buildElementDescriptor(
    selection({ attributes: { id: "submit", class: "btn primary" } }),
  );

  it("prefers the reported selector for copying", () => {
    expect(formatElementSelector(descriptor)).toBe("body > main > form > button:nth-of-type(2)");
  });

  it("falls back to the tag when no selector is reported", () => {
    const noSelector = buildElementDescriptor(selection({ selector: "", attributes: undefined }));
    expect(noSelector.path).toEqual([]);
    expect(formatElementSelector(noSelector)).toBe("button");
  });

  it("renders a copyable multi-line description", () => {
    expect(formatElementDescriptor(descriptor)).toBe(
      [
        "button#submit.btn.primary",
        "selector: body > main > form > button:nth-of-type(2)",
        "path: body > main > form > button:nth-of-type(2)",
        "box: 80\u00d731 at (10,21)",
        'text: "Place order"',
      ].join("\n"),
    );
  });

  it("renders a one-line label without quoting", () => {
    expect(describeElementDescriptor(descriptor)).toBe(
      "button#submit.btn.primary \u00b7 Place order",
    );
  });

  it("omits the text suffix when the element has none", () => {
    const empty = buildElementDescriptor(selection({ text: "   " }));
    expect(describeElementDescriptor(empty)).toBe("button.btn.primary");
    expect(formatElementDescriptor(empty)).not.toContain("text:");
  });
});
