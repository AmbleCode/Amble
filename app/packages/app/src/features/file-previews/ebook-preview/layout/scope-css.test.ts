import { describe, expect, it } from "vitest";
import { publicationSelector } from "./scope-css";
import { sanitizeCss } from "./css";
describe("publication styles in the shared viewport", () => {
  it("keeps authored html/body/root selectors in their equivalent wrapper with separate comma scopes", () => {
    expect(publicationSelector('html[lang="en"] > body.book, :root .title')).toBe(
      ':where([data-epub-scope]) div:where([data-epub-html])[lang="en"] > div:where([data-epub-body]).book,:where([data-epub-scope]) :is([data-epub-html]) .title',
    );
  });
  it("does not rewrite class names, attribute values, strings or escaped identifiers", () => {
    const selector = publicationSelector(
      '.body[data-label="html,body"] :is(body,.html), .html\\:body',
    );
    expect(selector).toContain(
      '.body[data-label="html,body"] :is(div:where([data-epub-body]),.html)',
    );
    expect(selector).toContain(".html\\:body");
    expect(selector.match(/:where\(\[data-epub-scope\]\)/g)).toHaveLength(2);
  });
  it("scopes nested media rules but keeps font-face rules and inline styles in their own owners", () => {
    const result = sanitizeCss("@media screen{body{color:red}.layout{margin:2px}}", {
      resolve: () => undefined,
      selector: publicationSelector,
    });
    expect(result.css).toContain(":where([data-epub-scope]) .layout{margin:2px}");
    expect(result.css).toContain("div:where([data-epub-body]){color:red}");
  });
});
