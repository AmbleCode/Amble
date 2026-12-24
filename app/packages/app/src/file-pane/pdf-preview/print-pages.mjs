// Rasterize all pages in order, independently of the reader's render window and
// zoom. The parent owns a script-free print document; the PDF frame cannot open
// dialogs, popups, navigate or access that document.
export async function printPdfPages({ pdf, send, signal }) {
  const check = () => {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  };
  send({ type: "amble.pdf.print", action: "begin", pages: pdf.numPages });
  let encodedSize = 0;
  for (let number = 1; number <= pdf.numPages; number++) {
    check();
    const page = await pdf.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(
      150 / 72,
      Math.sqrt(4_000_000 / (base.width * base.height)),
      8192 / base.width,
      8192 / base.height,
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const task = page.render({ canvas, viewport, intent: "print" });
    const cancel = () => task.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await task.promise;
      check();
      const image = canvas.toDataURL("image/png");
      encodedSize += image.length;
      if (encodedSize > 64 * 1024 * 1024) throw new Error("PDF_PRINT_TOO_LARGE");
      send({
        type: "amble.pdf.print",
        action: "page",
        number,
        image,
        width: base.width,
        height: base.height,
      });
    } finally {
      signal.removeEventListener("abort", cancel);
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  }
  check();
  send({ type: "amble.pdf.print", action: "complete" });
}
