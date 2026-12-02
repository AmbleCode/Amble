/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import { createAssistantSelectionClipboardContent } from "./content.web";
import {
  MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE,
  MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE,
} from "./markup";

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
});

function mountAndSelect(source: string, formulaOnly = false) {
  const message = document.createElement("div");
  message.dataset.testid = "assistant-message";
  message.innerHTML =
    '<div data-paseo-markdown-tag="p">Before <span><svg><path d="M0 0L1 1" /></svg></span> after <span data-paseo-markdown-tag="strong">bold</span>.</div>';
  const formula = message.querySelector("span")!;
  formula.setAttribute(MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE, source);
  document.body.append(message);
  const range = document.createRange();
  range.selectNodeContents(formulaOnly ? formula : message);
  const selection = window.getSelection()!;
  selection.addRange(range);
  return selection;
}

it("copies mixed formatted prose with exact delimiter-inclusive TeX", () => {
  const source = String.raw`\(\frac{a_b}{c^2}\)`;
  const copied = createAssistantSelectionClipboardContent(mountAndSelect(source));
  expect(copied?.plainText).toBe(`Before ${source} after **bold**.`);
  expect(copied?.html).not.toContain("<svg");
});

it("copies a formula selected on its own", () => {
  const source = String.raw`\[a < b\]`;
  const copied = createAssistantSelectionClipboardContent(mountAndSelect(source, true));
  expect(copied?.plainText).toBe(source);
  expect(copied?.html).not.toContain("<svg");
});

it("copies atomic formula source when only part of its SVG geometry is selected", () => {
  const source = String.raw`\(x+1\)`;
  const selection = mountAndSelect(source);
  const svg = document.querySelector("svg")!;
  svg.append(document.createElementNS("http://www.w3.org/2000/svg", "path"));
  const range = document.createRange();
  range.selectNode(svg.firstChild!);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(source);
});

it("does not add a formula when selection ends at its opening boundary", () => {
  const selection = mountAndSelect(String.raw`\(x+1\)`);
  const formula = document.querySelector(`[${MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE}]`)!;
  const before = formula.previousSibling!;
  const range = document.createRange();
  range.setStart(before, 0);
  range.setEnd(formula, 0);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe("Before");
});

it("does not add a formula when selection starts after its last child", () => {
  const selection = mountAndSelect(String.raw`\(x+1\)`);
  const formula = document.querySelector(`[${MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE}]`)!;
  const after = formula.nextSibling!;
  const range = document.createRange();
  range.setStart(formula, formula.childNodes.length);
  range.setEnd(after, after.textContent!.length);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe("after");
});

it("escapes formula source in the HTML clipboard without losing plain text", () => {
  const source = String.raw`\(<img src=x onerror=alert(1)>\)`;
  const copied = createAssistantSelectionClipboardContent(mountAndSelect(source, true));
  expect(copied?.plainText).toBe(source);
  expect(copied?.html).not.toContain("<img");
});

it("keeps selection outside assistant messages on its existing fallback path", () => {
  const selection = mountAndSelect(String.raw`\(x\)`);
  document.querySelector('[data-testid="assistant-message"]')!.removeAttribute("data-testid");
  expect(createAssistantSelectionClipboardContent(selection)).toBeNull();
});

it.each(["svg", "g", "path"])("does not copy unselected math at nested %s boundaries", (tag) => {
  const selection = mountAndSelect(String.raw`\(x+1\)`);
  const formula = document.querySelector(`[${MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE}]`)!;
  formula.querySelector("svg")!.innerHTML = '<g><path d="M0 0L1 1"/></g>';
  const nested = formula.querySelector(tag)!;
  const before = document.createRange();
  before.setStart(formula.previousSibling!, 0);
  before.setEnd(nested, 0);
  selection.removeAllRanges();
  selection.addRange(before);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe("Before");
  const after = document.createRange();
  after.setStart(nested, nested.childNodes.length);
  after.setEnd(formula.nextSibling!, formula.nextSibling!.textContent!.length);
  selection.removeAllRanges();
  selection.addRange(after);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe("after");
});

it("keeps an actually selected SVG text fragment atomic", () => {
  const source = String.raw`\(\text{abc}\)`;
  const selection = mountAndSelect(source);
  document.querySelector("svg")!.innerHTML = "<text>abc</text>";
  const text = document.querySelector("svg text")!.firstChild!;
  const range = document.createRange();
  range.setStart(text, 1);
  range.setEnd(text, 2);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(source);
});

function mountTextSource(source: string) {
  const selection = mountAndSelect(source);
  const formula = document.querySelector(`[${MARKDOWN_COPY_MATH_SOURCE_ATTRIBUTE}]`)!;
  formula.textContent = source;
  formula.setAttribute(MARKDOWN_COPY_MATH_SOURCE_TEXT_ATTRIBUTE, "true");
  return { selection, formula };
}

it("copies visible fallback source without escaping TeX in mixed Markdown", () => {
  const source = String.raw`\(\frac{a_b}{c^2}\)`;
  const { selection } = mountTextSource(source);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(
    `Before ${source} after **bold**.`,
  );
});

it.each([
  [0, 3],
  [2, 5],
  [4, 7],
])("copies only selected visible source characters %i through %i", (start, end) => {
  const source = String.raw`\(x_1\)`;
  const { selection, formula } = mountTextSource(source);
  const range = document.createRange();
  range.setStart(formula.firstChild!, start);
  range.setEnd(formula.firstChild!, end);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(
    source.slice(start, end),
  );
  const copied = createAssistantSelectionClipboardContent(selection)!;
  const html = new DOMParser().parseFromString(copied.html, "text/html");
  expect(html.body.textContent?.trim()).toBe(source.slice(start, end));
});

it.each(["a_b", String.raw`\frac{a_b}`])("keeps literal interior fallback selection %s", (part) => {
  const source = String.raw`\(\frac{a_b}{c^2}\)`;
  const { selection, formula } = mountTextSource(source);
  const range = document.createRange();
  range.setStart(formula.firstChild!, source.indexOf(part));
  range.setEnd(formula.firstChild!, source.indexOf(part) + part.length);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(part);
  const copied = createAssistantSelectionClipboardContent(selection)!;
  expect(new DOMParser().parseFromString(copied.html, "text/html").body.textContent?.trim()).toBe(
    part,
  );
});

it("preserves surrounding formatting and partial literal TeX in both MIME types", () => {
  const { selection, formula } = mountTextSource(String.raw`\(x_1\)`);
  const strong = document.createElement("span");
  strong.setAttribute("data-paseo-markdown-tag", "strong");
  strong.textContent = "Before";
  formula.previousSibling!.replaceWith(strong, document.createTextNode(" "));
  const range = document.createRange();
  range.setStart(strong.parentNode!, 0);
  range.setEnd(formula.firstChild!, 3);
  selection.removeAllRanges();
  selection.addRange(range);
  const copied = createAssistantSelectionClipboardContent(selection)!;
  expect(copied.plainText).toBe(String.raw`**Before** \(x`);
  const html = new DOMParser().parseFromString(copied.html, "text/html");
  expect(html.body.textContent?.trim()).toBe(String.raw`Before \(x`);
  expect(html.querySelector("strong")?.textContent).toBe("Before");
});

it("keeps literal HTML, dollars, backticks and whitespace safe in rich math source", () => {
  const source = "\\(<img src=x onerror=alert(1)> **a_b** ~~x~~ $$x$$ `x`  \\text{ a_b }\\)";
  const { selection, formula } = mountTextSource(source);
  const range = document.createRange();
  range.selectNodeContents(formula);
  selection.removeAllRanges();
  selection.addRange(range);
  const copied = createAssistantSelectionClipboardContent(selection)!;
  expect(copied.plainText).toBe(source);
  const html = new DOMParser().parseFromString(copied.html, "text/html");
  expect(html.body.textContent?.trim()).toBe(source);
  expect(html.querySelector("img,script,strong,del,code")).toBeNull();
});

it.each([
  String.raw`\(&amp;copy; &lt;tag&gt; [a_b] $$x$$ \)`,
  "\\[\n  a_b  & = 1\\\\\n\n    c & = 2\n\\]",
])("preserves literal entities and multiline source in both MIME types: %s", (source) => {
  const { selection, formula } = mountTextSource(source);
  const range = document.createRange();
  range.selectNodeContents(formula);
  selection.removeAllRanges();
  selection.addRange(range);
  const copied = createAssistantSelectionClipboardContent(selection)!;
  expect(copied.plainText).toBe(source);
  const html = new DOMParser().parseFromString(copied.html, "text/html");
  expect(html.body.textContent?.trim()).toBe(source);
  expect(html.querySelector("span")?.style.whiteSpace).toBe("pre-wrap");
});

it.each(["before", "after"])(
  "does not expand a visible source at the %s selection boundary",
  (edge) => {
    const { selection, formula } = mountTextSource(String.raw`\(x_1\)`);
    const range = document.createRange();
    if (edge === "before") {
      range.setStart(formula.previousSibling!, 0);
      range.setEnd(formula, 0);
    } else {
      range.setStart(formula, formula.childNodes.length);
      range.setEnd(formula.nextSibling!, formula.nextSibling!.textContent!.length);
    }
    selection.removeAllRanges();
    selection.addRange(range);
    expect(createAssistantSelectionClipboardContent(selection)?.plainText).toBe(
      edge === "before" ? "Before" : "after",
    );
  },
);
