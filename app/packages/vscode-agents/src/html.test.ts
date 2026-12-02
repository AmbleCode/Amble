import { test, expect } from "vitest";
import { createAgentsHtml } from "./html";
test("owned renderer denies network and script injection while exposing live UI owners", () => {
  const html = createAgentsHtml({
    nonce: "abcdefghijklmnop",
    cspSource: "vscode-webview:",
    scriptUri: "script.js",
    styleUri: "style.css",
  });
  expect(html).toContain("connect-src &#39;none&#39;");
  expect(html).toContain('id="model-details"');
  expect(html).toContain('id="new-model"');
  expect(() =>
    createAgentsHtml({ nonce: "bad", cspSource: "", scriptUri: "", styleUri: "" }),
  ).toThrow("AMBLE_VIEW_INVALID_NONCE");
});
