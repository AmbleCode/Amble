import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import MoveHorizontal from "lucide-react-native/icons/move-horizontal";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Check from "lucide-react-native/icons/check";
import Download from "lucide-react-native/icons/download";
import Printer from "lucide-react-native/icons/printer";

// The build adapter extracts the installed Lucide SVG nodes for this isolated
// document. Icons and control dimensions come from the same owners as app chrome.
function icon(nodes) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(key, value);
  for (const [tag, attributes] of nodes) {
    const child = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attributes))
      if (key !== "key") child.setAttribute(key, value);
    svg.append(child);
  }
  return svg;
}

export function createPdfToolbar({ labels, onPage, onZoom, onFit, onMode, onDownload, onPrint }) {
  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.setAttribute("role", "group");
  const group = (label, className) => {
    const element = document.createElement("div");
    element.className = `group ${className}`;
    element.setAttribute("role", "group");
    element.setAttribute("aria-label", label);
    toolbar.append(element);
    return element;
  };
  const button = (parent, label, nodes, action) => {
    const element = document.createElement("button");
    element.type = "button";
    element.title = label;
    element.setAttribute("aria-label", label);
    element.disabled = true;
    element.append(icon(nodes));
    element.addEventListener("click", action);
    parent.append(element);
    return element;
  };
  let currentPage = 1;
  let currentZoom = 1;
  const navigation = group(labels.page, "navigation");
  const previous = button(navigation, labels.previous, ChevronLeft, () => onPage(currentPage - 1));
  const pageField = document.createElement("label");
  pageField.className = "page-field";
  const pageLabel = document.createElement("span");
  pageLabel.className = "page-label";
  pageLabel.textContent = labels.page;
  const input = document.createElement("input");
  input.type = "number";
  input.min = "1";
  input.value = "1";
  input.inputMode = "numeric";
  input.setAttribute("aria-label", labels.page);
  input.disabled = true;
  input.addEventListener("focus", () => input.select());
  input.addEventListener("change", () => onPage(Number(input.value)));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur();
  });
  const count = document.createElement("span");
  count.className = "page-count";
  count.textContent = "/ —";
  pageField.append(pageLabel, input, count);
  navigation.append(pageField);
  const next = button(navigation, labels.next, ChevronRight, () => onPage(currentPage + 1));
  const zoomGroup = group(labels.zoom, "zoom-controls");
  const zoomOut = button(zoomGroup, labels.zoomOut, Minus, () => onZoom(currentZoom / 1.25));
  const percentage = document.createElement("output");
  percentage.className = "zoom-value";
  percentage.setAttribute("aria-label", labels.zoom);
  percentage.textContent = "—";
  zoomGroup.append(percentage);
  const zoomIn = button(zoomGroup, labels.zoomIn, Plus, () => onZoom(currentZoom * 1.25));
  const fit = button(zoomGroup, labels.fit, MoveHorizontal, onFit);
  fit.className = "fit-button";
  const fitLabel = document.createElement("span");
  fitLabel.textContent = labels.fit;
  fit.append(fitLabel);
  const options = group(labels.options, "options-controls");
  const menu = document.createElement("div");
  menu.className = "options-menu";
  menu.id = "pdf-options";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", labels.options);
  menu.hidden = true;
  const close = (restore = false) => {
    menu.hidden = true;
    more.setAttribute("aria-expanded", "false");
    if (restore) more.focus();
  };
  const more = button(options, labels.options, Ellipsis, () => {
    if (!menu.hidden) {
      close(true);
      return;
    }
    menu.hidden = false;
    more.setAttribute("aria-expanded", "true");
    menu.style.top = `${more.getBoundingClientRect().bottom + 2}px`;
    menu.style.right = `${Math.max(0, window.innerWidth - more.getBoundingClientRect().right)}px`;
    menu.querySelector("button:not(:disabled)")?.focus();
  });
  more.disabled = false;
  more.setAttribute("aria-haspopup", "menu");
  more.setAttribute("aria-controls", menu.id);
  more.setAttribute("aria-expanded", "false");
  const item = (label, nodes, action, role = "menuitem") => {
    const element = button(menu, label, nodes, () => {
      close(true);
      action();
    });
    element.setAttribute("role", role);
    const text = document.createElement("span");
    text.textContent = label;
    element.append(text);
    return element;
  };
  const continuous = item(labels.continuous, Check, () => onMode("continuous"), "menuitemradio");
  const single = item(labels.single, Check, () => onMode("single"), "menuitemradio");
  if (onDownload || onPrint) {
    const separator = document.createElement("hr");
    separator.setAttribute("role", "separator");
    menu.append(separator);
  }
  const download = onDownload && item(labels.download, Download, onDownload);
  const print = onPrint && item(labels.print, Printer, onPrint);
  const dismiss = (event) => {
    if (!menu.contains(event.target) && !more.contains(event.target)) close();
  };
  document.addEventListener("pointerdown", dismiss);
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key === "Tab") {
      close(event.key === "Escape");
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...menu.querySelectorAll("button:not(:disabled)")];
    const index = items.indexOf(document.activeElement);
    let nextIndex = (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    items[nextIndex]?.focus();
  });
  document.body.append(menu);
  document.body.append(toolbar);
  return {
    update({ pages, page, zoom, scale, mode, printing }) {
      currentPage = page;
      currentZoom = zoom;
      previous.disabled = !pages || page <= 1;
      next.disabled = !pages || page >= pages;
      input.disabled = !pages;
      input.value = String(page);
      input.max = String(pages || 1);
      input.style.width = `${Math.max(2, String(pages).length) + 1}ch`;
      count.textContent = `/ ${pages || "—"}`;
      zoomOut.disabled = !pages || zoom <= 0.25;
      zoomIn.disabled = !pages || zoom >= 4;
      fit.disabled = !pages;
      fit.setAttribute("aria-pressed", String(Boolean(pages && zoom === 1)));
      if (scale) percentage.textContent = `${Math.round(scale * 100)}%`;
      continuous.disabled = single.disabled = !pages;
      continuous.setAttribute("aria-checked", String(mode === "continuous"));
      single.setAttribute("aria-checked", String(mode === "single"));
      if (download) download.disabled = false;
      if (print) print.disabled = !pages || printing;
    },
    dispose() {
      document.removeEventListener("pointerdown", dismiss);
    },
  };
}
