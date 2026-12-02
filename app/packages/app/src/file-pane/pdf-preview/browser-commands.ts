import type { BrowserCommandContext } from "vitest/node";
import { defineBrowserCommand } from "@vitest/browser-playwright";

// DOM assertions in the test frame cannot inspect an opaque sandbox. Read it
// through Playwright, keeping the production sandbox and CSP fully enabled.
export const pdfFrameState = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext, scrollToPage?: number) => {
    return iframe
      .getByTestId("file-pdf-preview")
      .contentFrame()
      .locator("body")
      .evaluate((body, destination) => {
        const stage = body.querySelector<HTMLElement>(".stage");
        if (destination && stage) {
          const target = body.querySelector<HTMLElement>(`.page[data-page="${destination}"]`);
          if (target) stage.scrollTop = target.offsetTop - stage.offsetTop;
        }
        const current = body.querySelector(`.page[data-page="${body.dataset.pdfPage}"]`) ?? body;
        const canvas = current.querySelector("canvas");
        function controls() {
          return {
            continuousSelected: body
              .querySelector('[role="menuitemradio"]')
              ?.getAttribute("aria-checked"),
            previousDisabled: body.querySelector<HTMLButtonElement>(".navigation button")?.disabled,
            nextDisabled: body.querySelector<HTMLButtonElement>(".navigation button:last-child")
              ?.disabled,
            zoom: body.querySelector(".zoom-value")?.textContent,
            fitSelected: body.querySelector(".fit-button")?.getAttribute("aria-pressed"),
          };
        }
        const status = body.querySelector<HTMLElement>('[role="status"]');
        return {
          controlsVisible: Array.from(body.querySelectorAll("button, input")).some(
            (element) => element.getBoundingClientRect().height > 0,
          ),
          page: body.dataset.pdfPage ?? "",
          text: current.querySelector(".textLayer")?.textContent ?? "",
          mode: body.dataset.pdfMode,
          ...controls(),
          renderedPages: [...body.querySelectorAll('.page[data-ready="true"]')].map((node) =>
            Number((node as HTMLElement).dataset.page),
          ),
          canvasCount: body.querySelectorAll(".page canvas").length,
          scrollTop: stage?.scrollTop ?? 0,
          message: status?.hidden ? "" : (status?.textContent ?? ""),
          width: canvas?.getBoundingClientRect().width ?? 0,
          canvasHasInk: canvas
            ? canvas
                .getContext("2d")!
                .getImageData(0, 0, canvas.width, canvas.height)
                .data.some((channel, i) => i % 4 !== 3 && channel < 200)
            : false,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          links: body.querySelectorAll("a, object, embed").length,
          network: performance
            .getEntriesByType("resource")
            .filter((entry) => /^https?:/.test(entry.name))
            .map((entry) => entry.name),
        };
      }, scrollToPage);
  },
);

declare module "vitest/browser" {
  interface BrowserCommands {
    pdfFrameState: (scrollToPage?: number) => ReturnType<typeof pdfFrameState>;
  }
}
