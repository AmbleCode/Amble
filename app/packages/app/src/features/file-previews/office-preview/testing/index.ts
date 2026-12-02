import type { BrowserCommandContext } from "vitest/node";
import { defineBrowserCommand } from "@vitest/browser-playwright";

/** Inspect the real opaque frame without changing its production sandbox or CSP. */
export const officeLayoutFrameState = defineBrowserCommand(
  async (
    { iframe }: BrowserCommandContext,
    testID: string = "office-layout",
    headingText: string = "Styled document with image",
  ) => {
    return iframe
      .getByTestId(testID)
      .contentFrame()
      .locator("body")
      .evaluate((body, requestedHeading) => {
        const styleWidth = (element: Element | null) =>
          element ? getComputedStyle(element).width : null;
        const title = [...body.querySelectorAll("p,h1,h2")].find(
          (node) => node.textContent === requestedHeading,
        );
        const image = body.querySelector<HTMLImageElement>("img");
        const imageFrame = image?.parentElement;
        let parentAccess = false;
        try {
          parentAccess = !!parent.document.body;
        } catch {
          /* Opaque sandbox denied access. */
        }
        return {
          text: body.textContent ?? "",
          pages: body.querySelectorAll("section.docx").length,
          layoutWidth: styleWidth(body.querySelector(".layout")),
          viewportWidth: innerWidth,
          width: body.querySelector("section.docx")
            ? getComputedStyle(body.querySelector("section.docx")!).width
            : null,
          headingColor: title ? getComputedStyle(title.querySelector("span") ?? title).color : null,
          headingSize: title
            ? getComputedStyle(title.querySelector("span") ?? title).fontSize
            : null,
          headingFamily: title
            ? getComputedStyle(title.querySelector("span") ?? title).fontFamily
            : null,
          fonts: [...document.fonts].map((font) => ({ family: font.family, status: font.status })),
          audioDuration: body.querySelector("audio")?.duration ?? 0,
          audioTime: body.querySelector("audio")?.currentTime ?? 0,
          imageWidth: image?.naturalWidth ?? 0,
          images: body.querySelectorAll("img,image").length,
          imageFrameWidth: imageFrame ? getComputedStyle(imageFrame).width : null,
          imageFrameHeight: imageFrame ? getComputedStyle(imageFrame).height : null,
          imageLeft: image ? getComputedStyle(image).left : null,
          links: body.querySelectorAll("a[href],form,iframe,object,embed").length,
          parentAccess,
          network: performance
            .getEntriesByType("resource")
            .filter((entry) => /^https?:/.test(entry.name))
            .map((entry) => entry.name),
          nativeReady: body.dataset.ready === "true",
          scrollY,
        };
      }, headingText);
  },
);

/** Move the real opaque viewport immediately before changing its parent's mode. */
export const officeLayoutScrollThenReading = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext, y: number) => {
    await iframe
      .getByTestId("office-layout")
      .contentFrame()
      .locator("body")
      .evaluate((_body, vertical) => scrollTo(0, vertical), y);
    await iframe
      .getByRole("button", { name: "Reading", exact: true })
      .evaluate((button) => (button as HTMLElement).click());
  },
);
export const officeLayoutPlayAudio = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext) => {
    return iframe
      .getByTestId("office-layout")
      .contentFrame()
      .locator("audio")
      .evaluate(async (element) => {
        const audio = element as HTMLAudioElement;
        audio.muted = true;
        await audio.play();
        await new Promise((resolve) => setTimeout(resolve, 70));
        audio.pause();
        return { time: audio.currentTime, duration: audio.duration, ready: audio.readyState };
      });
  },
);
declare module "vitest/browser" {
  interface BrowserCommands {
    officeLayoutScrollThenReading: (y: number) => ReturnType<typeof officeLayoutScrollThenReading>;
    officeLayoutPlayAudio: () => ReturnType<typeof officeLayoutPlayAudio>;
    officeLayoutFrameState: (
      testID?: string,
      headingText?: string,
    ) => ReturnType<typeof officeLayoutFrameState>;
  }
}
