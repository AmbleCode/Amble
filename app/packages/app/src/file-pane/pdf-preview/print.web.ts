// Only raster images produced by our own isolated reader enter this document.
// It permits same-origin DOM access and printing, but no scripts, network,
// forms, popups or top navigation. The reader keeps its opaque allow-scripts sandbox.
interface PrintPage extends Record<string, unknown> {
  number: number;
  image: string;
  width: number;
  height: number;
}
function isPrintPage(data: Record<string, unknown>): data is PrintPage {
  return (
    typeof data.image === "string" &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.image) &&
    typeof data.width === "number" &&
    Number.isFinite(data.width) &&
    data.width > 0 &&
    data.width <= 14400 &&
    typeof data.height === "number" &&
    Number.isFinite(data.height) &&
    data.height > 0 &&
    data.height <= 14400
  );
}
export function createPdfPrintSession(title: string, onResult: (success: boolean) => void) {
  let frame: HTMLIFrameElement | undefined;
  let pageCount = 0;
  let received = 0;
  let size = 0;
  let disposed = false;
  let pending: Promise<unknown>[] = [];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const dispose = () => {
    disposed = true;
    clearTimeout(timeout);
    frame?.remove();
    frame = undefined;
    pending = [];
  };
  const fail = () => {
    dispose();
    onResult(false);
  };
  return {
    receive(data: Record<string, unknown>) {
      if (data.action === "cancel") {
        dispose();
        return;
      }
      if (data.action === "begin") {
        dispose();
        disposed = false;
        received = size = 0;
        if (
          !Number.isInteger(data.pages) ||
          (data.pages as number) < 1 ||
          (data.pages as number) > 10000
        ) {
          fail();
          return;
        }
        pageCount = data.pages as number;
        frame = document.createElement("iframe");
        frame.title = title;
        frame.dataset.testid = "file-pdf-print";
        frame.setAttribute("sandbox", "allow-same-origin allow-modals");
        frame.setAttribute("aria-hidden", "true");
        frame.tabIndex = -1;
        Object.assign(frame.style, {
          position: "fixed",
          width: "1px",
          height: "1px",
          opacity: "0",
          pointerEvents: "none",
        });
        document.body.append(frame);
        const doc = frame.contentDocument!;
        const meta = doc.createElement("meta");
        meta.httpEquiv = "Content-Security-Policy";
        meta.content =
          "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
        doc.head.append(meta);
        doc.title = title;
        const style = doc.createElement("style");
        style.textContent =
          "@page{margin:0}html,body{margin:0;padding:0}img{display:block;width:100%;height:auto;break-after:page;break-inside:avoid}img:last-child{break-after:auto}";
        doc.head.append(style);
        // Abandoned preparation cannot retain a hidden document indefinitely.
        timeout = setTimeout(fail, 120000);
        return;
      }
      if (disposed || !frame) return;
      if (data.action === "page") {
        if (!isPrintPage(data) || data.number !== received + 1 || received >= pageCount) {
          fail();
          return;
        }
        const { image, width, height } = data;
        size += image.length;
        if (size > 64 * 1024 * 1024) {
          fail();
          return;
        }
        received++;
        const doc = frame.contentDocument!;
        const img = doc.createElement("img");
        img.alt = "";
        img.style.width = `${width}pt`;
        img.style.height = `${height}pt`;
        pending.push(
          new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener(
              "error",
              () => {
                fail();
                resolve();
              },
              { once: true },
            );
          }),
        );
        img.src = image;
        doc.body.append(img);
        // Chromium honours the first page size, fitting mixed sizes as needed.
        if (received === 1) {
          const style = doc.createElement("style");
          style.textContent = `@page{size:${width}pt ${height}pt}`;
          doc.head.append(style);
        }
      } else if (data.action === "complete") {
        if (received !== pageCount) {
          fail();
          return;
        }
        const currentFrame = frame;
        void Promise.all(pending)
          .then(() => {
            if (disposed || frame !== currentFrame) return undefined;
            clearTimeout(timeout);
            currentFrame.contentWindow!.addEventListener("afterprint", dispose, { once: true });
            // A browser that does not dispatch afterprint still has bounded cleanup.
            timeout = setTimeout(dispose, 120000);
            currentFrame.contentWindow!.print();
            onResult(true);
            return undefined;
          })
          .catch(() => {
            if (!disposed && frame === currentFrame) fail();
          });
      }
    },
    dispose,
  };
}
