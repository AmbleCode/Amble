const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const ts = require("typescript");
const { chromium } = require("playwright");

test("native embedding proof uses receiver DOM intrinsics and refuses child spoofs", async (t) => {
  const compiled = ts.transpileModule(readFileSync(join(__dirname, "message-source.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(
    '<iframe id="studio" srcdoc="Studio"></iframe><iframe id="project" srcdoc="Project"></iframe>',
  );
  const result = await page.evaluate((source) => {
    const exported = {};
    new Function("exports", source)(exported);
    const owns = exported.captureStudioFrameOwner(Document.prototype, HTMLIFrameElement.prototype);
    const target = document.getElementById("studio").contentWindow;
    const child = document.getElementById("project").contentWindow;
    // The actual VS Code preload masks these references before our script loads.
    target.parent = target;
    target.top = target;
    target.frameElement = null;
    const origin = window.origin;
    const admits = (sender, eventOrigin = origin) =>
      exported.isStudioNativeMessageSource(sender, target, eventOrigin, owns);
    const parentAccepted = admits(window);
    // A malicious same-origin child substitutes both document query and iframe getter.
    child.document.body.innerHTML = "<iframe></iframe>";
    const fabricated = child.document.querySelector("iframe");
    Object.defineProperty(fabricated, "contentWindow", { value: target });
    child.document.querySelectorAll = () => [fabricated];
    const childDenied = !admits(child);
    const objectDenied = !admits({ document });
    const wrongOriginDenied = !admits(window, "https://project.test");
    const channel = new MessageChannel();
    const portDenied = !admits(channel.port1);
    channel.port1.close();
    channel.port2.close();
    return { parentAccepted, childDenied, objectDenied, wrongOriginDenied, portDenied };
  }, compiled);
  assert.deepEqual(result, {
    parentAccepted: true,
    childDenied: true,
    objectDenied: true,
    wrongOriginDenied: true,
    portDenied: true,
  });
});
