import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import viewerCss from "pdfjs-dist/web/pdf_viewer.css";
import assets from "amble-pdf-assets";
import { createPdfToolbar } from "./toolbar.mjs";
import { createPdfPages } from "./pages.mjs";
import { printPdfPages } from "./print-pages.mjs";
import { pdfStyles } from "./styles.mjs";

// Bundled assets only; no executable PDF links, forms or document scripts.
globalThis.pdfjsWorker = { WorkerMessageHandler };
const configNode = document.getElementById("pdf-config");
const config = JSON.parse(configNode.textContent);
configNode.remove();
const { labels, theme } = config;
const nativeSend = window.ReactNativeWebView?.postMessage.bind(window.ReactNativeWebView);
function send(message) {
  message.documentId = config.documentId;
  if (nativeSend) nativeSend(JSON.stringify(message));
  else window.parent.postMessage(message, "*");
}
if (!config.thumbnail) {
  let lastActivity = 0;
  const activity = () => {
    const now = Date.now();
    if (now - lastActivity < 1000) return;
    lastActivity = now;
    send({ type: "amble.preview.activity" });
  };
  for (const event of ["pointerdown", "pointermove", "keydown", "input", "wheel"])
    document.addEventListener(event, activity, { capture: true, passive: true });
}
const decode = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
class BundledData {
  async fetch({ kind, filename }) {
    const value = assets[`${kind}/${filename}`];
    if (!value) throw new Error("PDF_ASSET_UNAVAILABLE");
    return decode(value);
  }
}
const style = document.createElement("style");
style.textContent = viewerCss + pdfStyles(theme);
if (config.thumbnail)
  style.textContent +=
    ".toolbar,.password,.options-menu{display:none!important}.stage{overflow:hidden;display:flex;align-items:center;justify-content:center}.textLayer{display:none}.message{position:absolute;z-index:1}";
document.head.append(style);
function node(tag, className, parent) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  parent.append(element);
  return element;
}
let pdf;
let disposed = false;
let printing;
let state = { page: 1, zoom: 1, mode: config.thumbnail ? "single" : "continuous" };
const toolbar = createPdfToolbar({
  labels,
  onPage: (value) => pages.page(value),
  onZoom: (value) => pages.zoom(value),
  onFit: () => pages.zoom(1),
  onMode: (value) => pages.mode(value),
  onDownload: config.download ? () => send({ type: "amble.pdf.download" }) : undefined,
  onPrint: config.print ? printDocument : undefined,
});
const message = node("p", "message", document.body);
message.setAttribute("role", "status");
message.textContent = labels.loading;
const passwordForm = node("div", "password", document.body);
passwordForm.hidden = true;
const passwordInput = node("input", "", passwordForm);
passwordInput.type = "password";
passwordInput.autocomplete = "off";
passwordInput.setAttribute("aria-label", labels.password);
passwordInput.placeholder = labels.password;
const unlock = node("button", "", passwordForm);
unlock.type = "button";
unlock.textContent = labels.unlock;
let submitPassword;
function unlockDocument() {
  if (!submitPassword || !passwordInput.value) return;
  const password = passwordInput.value;
  passwordInput.value = "";
  passwordForm.hidden = true;
  message.textContent = labels.loading;
  submitPassword(password);
}
unlock.addEventListener("click", unlockDocument);
passwordInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") unlockDocument();
});
const stage = node("div", "stage", document.body);
stage.setAttribute("aria-label", labels.page);
function updateControls() {
  toolbar.update({ pages: pdf?.numPages ?? 0, ...state, printing: Boolean(printing) });
}
const pages = createPdfPages({
  stage,
  theme,
  thumbnail: config.thumbnail,
  onState(value) {
    state = value;
    updateControls();
    document.body.dataset.pdfPage = value.ready ? String(value.page) : "";
    document.body.dataset.pdfMode = value.mode;
    if (!printing) {
      message.hidden = value.ready;
      message.textContent = value.failed ? `${labels.failed} (PDF_RENDER_FAILED)` : labels.loading;
    }
  },
  onError() {
    message.hidden = false;
    message.textContent = `${labels.failed} (PDF_RENDER_FAILED)`;
  },
});
async function printDocument() {
  if (!pdf || printing || disposed) return;
  const controller = new AbortController();
  printing = controller;
  updateControls();
  message.hidden = false;
  message.textContent = labels.preparingPrint;
  try {
    await printPdfPages({ pdf, send, signal: controller.signal });
    if (!disposed) message.hidden = true;
  } catch {
    if (!disposed) {
      message.hidden = false;
      message.textContent = `${labels.printFailed} (PDF_PRINT_FAILED)`;
    }
    send({ type: "amble.pdf.print", action: "cancel" });
  } finally {
    printing = undefined;
    if (!disposed) updateControls();
  }
}
window.addEventListener("message", (event) => {
  if (
    event.source !== window.parent ||
    event.data?.documentId !== config.documentId ||
    event.data.type !== "amble.pdf.print.result"
  )
    return;
  if (event.data.success === false) {
    printing?.abort();
    message.hidden = false;
    message.textContent = `${labels.printFailed} (PDF_PRINT_FAILED)`;
  }
});
let loading;
async function loadDocument() {
  try {
    loading = getDocument({
      data: decode(config.data),
      useWorkerFetch: false,
      BinaryDataFactory: BundledData,
      useSystemFonts: true,
      enableXfa: false,
      stopAtErrors: true,
      canvasMaxAreaInBytes: 16 * 1024 * 1024,
    });
    config.data = "";
    loading.onPassword = (updatePassword, reason) => {
      if (config.thumbnail) {
        message.textContent = labels.password;
        return;
      }
      submitPassword = updatePassword;
      passwordForm.hidden = false;
      message.textContent = reason === 2 ? labels.wrongPassword : labels.password;
      passwordInput.focus();
    };
    const documentProxy = await loading.promise;
    if (disposed) return;
    pdf = documentProxy;
    updateControls();
    await pages.load(pdf);
  } catch {
    if (!disposed) message.textContent = `${labels.failed} (PDF_LOAD_FAILED)`;
  }
}
void loadDocument();
let lastWidth = stage.clientWidth;
let lastHeight = stage.clientHeight;
const observer = new ResizeObserver(() => {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width <= 0 || height <= 0 || (lastWidth === width && lastHeight === height)) return;
  const needsLayout = lastWidth !== width || config.thumbnail;
  lastWidth = width;
  lastHeight = height;
  if (needsLayout) pages.resize();
});
observer.observe(stage);
window.addEventListener(
  "pagehide",
  () => {
    disposed = true;
    observer.disconnect();
    printing?.abort();
    pages.dispose();
    toolbar.dispose();
    void loading?.destroy();
  },
  { once: true },
);
