import { TextLayer } from "pdfjs-dist/legacy/build/pdf.mjs";

// Page placeholders retain scroll geometry; only the viewport and its neighbours
// own PDF pages, canvases and selectable text. One queue owns rendering/cancellation.
export function createPdfPages({ stage, theme, thumbnail, onState, onError }) {
  let pdf;
  let entries = [];
  let active = new Map();
  let pageNumber = 1;
  let zoom = 1;
  let mode = thumbnail ? "single" : "continuous";
  let generation = 0;
  let running = false;
  let disposed = false;
  let scheduled;
  let jump = false;

  function scaleFor(base) {
    const width = Math.max(1, stage.clientWidth - 2 * theme.spacing) / base.width;
    return thumbnail
      ? Math.min(width, Math.max(1, stage.clientHeight - 2 * theme.spacing) / base.height)
      : width * zoom;
  }
  function report() {
    const entry = entries[pageNumber - 1];
    onState({
      page: pageNumber,
      zoom,
      mode,
      scale: entry && scaleFor(entry.base),
      ready: active.get(pageNumber)?.ready === true,
      failed: active.get(pageNumber)?.failed === true,
    });
  }
  function layout() {
    let top = theme.spacing;
    for (const entry of entries) {
      const scale = scaleFor(entry.base);
      entry.width = entry.base.width * scale;
      entry.height = entry.base.height * scale;
      entry.top = top;
      entry.node.hidden = mode === "single" && entry.number !== pageNumber;
      entry.node.style.width = `${entry.width}px`;
      entry.node.style.height = `${entry.height}px`;
      entry.node.style.setProperty("--scale-factor", String(scale));
      entry.node.style.setProperty("--total-scale-factor", String(scale));
      if (!entry.node.hidden) top += entry.height + theme.spacing;
    }
  }
  function release(number) {
    const state = active.get(number);
    if (!state) return;
    active.delete(number);
    state.task?.cancel();
    state.text?.cancel();
    entries[number - 1].node.replaceChildren();
    delete entries[number - 1].node.dataset.ready;
    if (state.canvas) state.canvas.width = state.canvas.height = 0;
    // cleanup can be retried after a cancelled render has settled.
    void state.task?.promise.catch(() => {}).finally(() => state.page?.cleanup());
    state.page?.cleanup();
  }
  function invalidate() {
    generation++;
    for (const number of active.keys()) release(number);
  }
  function visible() {
    if (mode === "single") return [pageNumber];
    const top = stage.scrollTop;
    const bottom = top + stage.clientHeight;
    // Binary search the first intersecting placeholder rather than scanning the
    // whole document on each wheel/touch event.
    let low = 0;
    let high = entries.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const entry = entries[middle];
      if (entry.top + entry.height <= top) low = middle + 1;
      else high = middle;
    }
    const numbers = [];
    for (let i = low; i < entries.length && entries[i].top < bottom; i++) numbers.push(i + 1);
    return numbers.length ? numbers : [pageNumber];
  }
  function desired() {
    const numbers = visible();
    if (mode === "single") return numbers;
    if (numbers[0] > 1) numbers.unshift(numbers[0] - 1);
    if (numbers.at(-1) < entries.length) numbers.push(numbers.at(-1) + 1);
    return numbers;
  }
  async function renderOne(number, wanted) {
    const current = generation;
    const state = { ready: false };
    active.set(number, state);
    const entry = entries[number - 1];
    const obsolete = () => current !== generation || active.get(number) !== state || disposed;
    try {
      const page = await pdf.getPage(number);
      if (obsolete()) {
        page.cleanup();
        return;
      }
      state.page = page;
      const base = page.getViewport({ scale: 1 });
      if (entry.base.width !== base.width || entry.base.height !== base.height) {
        const anchor = entries[pageNumber - 1];
        const offset = stage.scrollTop - anchor.top;
        entry.base = base;
        layout();
        if (mode === "continuous") stage.scrollTop = anchor.top + offset;
      }
      const viewport = page.getViewport({ scale: scaleFor(base) });
      const budget = thumbnail ? 250_000 : Math.min(4_000_000, 16_000_000 / wanted.length);
      const density = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(budget / (viewport.width * viewport.height)),
        8192 / viewport.width,
        8192 / viewport.height,
      );
      const canvas = document.createElement("canvas");
      state.canvas = canvas;
      canvas.width = Math.max(1, Math.floor(viewport.width * density));
      canvas.height = Math.max(1, Math.floor(viewport.height * density));
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      canvas.setAttribute("aria-hidden", "true");
      entry.node.append(canvas);
      state.task = page.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] });
      await state.task.promise;
      if (obsolete()) return;
      if (!thumbnail) {
        const text = document.createElement("div");
        text.className = "textLayer";
        entry.node.append(text);
        state.text = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: text,
          viewport,
        });
        await state.text.render();
      }
      if (obsolete()) return;
      state.ready = true;
      entry.node.dataset.ready = "true";
      report();
    } catch (error) {
      if (obsolete()) return;
      if (error?.name !== "RenderingCancelledException" && error?.name !== "AbortException") {
        state.failed = true;
        onError();
        report();
      }
      // Keep a failed slot until explicit navigation/zoom retries it.
    }
  }
  async function pump() {
    if (running || !pdf || disposed || stage.clientWidth <= 0 || stage.clientHeight <= 0) return;
    running = true;
    try {
      while (true) {
        if (disposed) break;
        const wanted = desired();
        for (const number of active.keys()) if (!wanted.includes(number)) release(number);
        const number = [pageNumber, ...wanted].find((n) => wanted.includes(n) && !active.has(n));
        if (!number) break;
        await renderOne(number, wanted);
      }
    } finally {
      running = false;
    }
  }
  function schedule() {
    if (scheduled || disposed) return;
    scheduled = requestAnimationFrame(() => {
      scheduled = undefined;
      void pump();
    });
  }
  function scroll() {
    if (!pdf || mode === "single") return;
    if (!jump) {
      const top = stage.scrollTop;
      const bottom = top + stage.clientHeight;
      const numbers = visible();
      pageNumber = numbers.reduce((best, number) => {
        const area = (n) =>
          Math.max(
            0,
            Math.min(bottom, entries[n - 1].top + entries[n - 1].height) -
              Math.max(top, entries[n - 1].top),
          );
        return area(number) > area(best) ? number : best;
      }, numbers[0]);
      report();
    }
    jump = false;
    // Cancel work immediately when its page leaves the render window.
    const wanted = desired();
    for (const number of active.keys()) if (!wanted.includes(number)) release(number);
    schedule();
  }
  stage.addEventListener("scroll", scroll, { passive: true });
  return {
    async load(documentProxy) {
      pdf = documentProxy;
      const page = await pdf.getPage(1);
      if (disposed) return;
      const base = page.getViewport({ scale: 1 });
      entries = Array.from({ length: thumbnail ? 1 : pdf.numPages }, (_, i) => {
        const node = document.createElement("div");
        node.className = "page";
        node.dataset.page = String(i + 1);
        stage.append(node);
        return { number: i + 1, node, base };
      });
      page.cleanup();
      layout();
      report();
      schedule();
    },
    page(value) {
      if (!pdf || !Number.isInteger(value) || value < 1 || value > entries.length) {
        report();
        return;
      }
      pageNumber = value;
      if (active.get(value)?.failed) release(value);
      if (mode === "single") {
        invalidate();
        layout();
      }
      jump = true;
      stage.scrollTop = mode === "single" ? 0 : entries[value - 1].top - theme.spacing;
      report();
      schedule();
    },
    zoom(value) {
      zoom = Math.min(4, Math.max(0.25, value));
      this.resize();
    },
    mode(value) {
      if ((value !== "single" && value !== "continuous") || value === mode) return;
      mode = value;
      invalidate();
      layout();
      this.page(pageNumber);
    },
    resize() {
      if (!entries.length || stage.clientWidth <= 0) return;
      const anchor = entries[pageNumber - 1];
      const fraction =
        (stage.scrollTop - (mode === "single" ? theme.spacing : anchor.top)) / anchor.height;
      invalidate();
      layout();
      jump = true;
      stage.scrollTop = (mode === "single" ? theme.spacing : anchor.top) + fraction * anchor.height;
      report();
      schedule();
    },
    dispose() {
      disposed = true;
      invalidate();
      cancelAnimationFrame(scheduled);
      stage.removeEventListener("scroll", scroll);
    },
  };
}
