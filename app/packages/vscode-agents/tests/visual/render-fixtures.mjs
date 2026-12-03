// Renders the REAL createAgentsHtml + media/view.{css,js} with a stub VS Code API and screenshots with headless Edge.
// Usage: node tests/visual/render-fixtures.mjs [fixtureNameFilter]   (env THEMES=dark,light,hc  EDGE=path)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fixtures } from "./fixtures.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const edge =
  process.env.EDGE || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const tooling = createRequire(path.resolve(root, "../vscode/package.json"));
const ts = tooling("typescript");
const mod = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync(path.join(root, "src/html.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
)(mod);
const { chromium } = tooling("playwright");
const browser = await chromium.launch({ executablePath: edge, headless: true });
const fx = path.join(here, "fixtures"),
  out = path.join(here, "out");
fs.mkdirSync(fx, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const common =
  "--vscode-font-family:'Segoe UI',sans-serif;--vscode-font-size:13px;--vscode-editor-font-family:Consolas,monospace;";
const themes = {
  dark: `:root{${common}--vscode-foreground:#cccccc;--vscode-descriptionForeground:#9d9d9d;--vscode-editor-background:#1f1f1f;--vscode-sideBar-background:#181818;--vscode-focusBorder:#0078d4;--vscode-button-background:#0078d4;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#313131;--vscode-button-secondaryForeground:#ccc;--vscode-input-background:#313131;--vscode-input-border:#3c3c3c;--vscode-input-foreground:#ccc;--vscode-panel-border:#2b2b2b;--vscode-errorForeground:#f85149;--vscode-list-hoverBackground:#2a2d2e;--vscode-list-activeSelectionBackground:#04395e;--vscode-list-activeSelectionForeground:#fff;--vscode-editorWidget-background:#202020;--vscode-widget-border:#313131}`,
  light: `:root{${common}--vscode-foreground:#3b3b3b;--vscode-descriptionForeground:#717171;--vscode-editor-background:#ffffff;--vscode-sideBar-background:#f8f8f8;--vscode-focusBorder:#005fb8;--vscode-button-background:#005fb8;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#e5e5e5;--vscode-button-secondaryForeground:#3b3b3b;--vscode-input-background:#fff;--vscode-input-border:#cecece;--vscode-input-foreground:#3b3b3b;--vscode-panel-border:#e5e5e5;--vscode-errorForeground:#f85149;--vscode-list-hoverBackground:#f2f2f2;--vscode-list-activeSelectionBackground:#e4e6f1;--vscode-list-activeSelectionForeground:#000;--vscode-editorWidget-background:#f8f8f8;--vscode-widget-border:#c8c8c8}`,
  hc: `:root{${common}--vscode-foreground:#fff;--vscode-descriptionForeground:#fff;--vscode-editor-background:#000;--vscode-sideBar-background:#000;--vscode-focusBorder:#f38518;--vscode-contrastBorder:#6fc3df;--vscode-button-background:#000;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#000;--vscode-button-secondaryForeground:#fff;--vscode-input-background:#000;--vscode-input-border:#6fc3df;--vscode-input-foreground:#fff;--vscode-panel-border:#6fc3df;--vscode-errorForeground:#f48771;--vscode-list-hoverBackground:#000;--vscode-list-activeSelectionBackground:#000;--vscode-list-activeSelectionForeground:#fff;--vscode-editorWidget-background:#000;--vscode-widget-border:#6fc3df}`,
};
const bodyClass = { dark: "vscode-dark", light: "vscode-light", hc: "vscode-high-contrast" };
const nonce = "abcdefghijklmnop";
const sizes = { narrow: [320, 700], wide: [1000, 700] };
const filter = process.argv[2];
const selectedThemes = process.env.THEMES ? process.env.THEMES.split(",") : ["dark", "light"];

for (const [name, def] of Object.entries(fixtures)) {
  if (filter && !name.includes(filter)) continue;
  for (const t of selectedThemes) {
    const dir = path.join(fx, `${name}-${t}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "theme.css"), themes[t]);
    let html = mod.createAgentsHtml({
      nonce,
      cspSource: "file:",
      scriptUri: pathToFileURL(path.join(root, "media/view.js")).href,
      styleUri: pathToFileURL(path.join(root, "media/view.css")).href,
    });
    // Theme variables are injected the way VS Code injects them: a stylesheet plus a body class.
    const stub = `<link rel="stylesheet" href="theme.css"><script nonce="${nonce}">window.__sent=[];window.acquireVsCodeApi=()=>({postMessage:v=>window.__sent.push(v),getState:()=>undefined,setState:()=>{}});document.addEventListener("DOMContentLoaded",()=>{document.body.className=${JSON.stringify(bodyClass[t])}});</script>`;
    html = html.replace("<title>", stub + "<title>");
    const run = `<script nonce="${nonce}">(()=>{const steps=${JSON.stringify(def.steps)};let scope;const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{document.body.className=${JSON.stringify(bodyClass[t])};for(const s of steps){
 if(s.host){scope=s.host.scopeKey;window.postMessage({type:"host",host:s.host,runtimeSettingsAvailable:true,pinned:false,pinnedElsewhere:false},"*")}
 else if(s.state){window.postMessage({type:"state",scopeKey:scope,state:s.state},"*")}
 else if(s.click){document.querySelector(s.click).click()}
 else if(s.select){const e=document.querySelector(s.select[0]);e.value=s.select[1];e.dispatchEvent(new Event("change",{bubbles:true}))}
 await tick()}document.title="done"})()})();</script>`;
    html = html.replace("</body>", run + "</body>");
    const file = path.join(dir, "index.html");
    fs.writeFileSync(file, html);
    for (const [sz, [w, h]] of Object.entries(sizes)) {
      const png = path.join(out, `${name}-${t}-${sz}.png`);
      // Headless Edge CLI enforces a ~500px minimum window width, so exact narrow widths use Edge via Playwright.
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(pathToFileURL(file).href);
      await page
        .waitForFunction(() => document.title === "done", null, { timeout: 15000 })
        .catch(() => {});
      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.screenshot({ path: png });
      await page.close();
      console.log("ok  ", path.relative(root, png));
    }
  }
}
await browser.close();
