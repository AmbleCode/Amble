import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { DemoVideoPlayer } from "./demo-video.web";

vi.mock("./demo-media", () => ({ resolveDemoImage: () => ({ uri: "bundled:poster.png" }) }));
vi.mock("react-native", () => ({
  Platform: { OS: "web", select: (o: Record<string, unknown>) => o.web ?? o.default },
  Image: { resolveAssetSource: (source: { uri: string }) => source },
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

const video = {
  src: "https://github.com/AmbleCode/amble-releases/releases/download/v1/demo.mp4",
  poster: "video-editor/poster.png",
  alt: "Editing a clip",
};

async function mount(reducedMotion: boolean) {
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(dom.window.document.getElementById("root")!);
  await act(async () =>
    root.render(<DemoVideoPlayer video={video} reducedMotion={reducedMotion} />),
  );
  const element = dom.window.document.querySelector("video")!;
  return {
    element,
    close: async () => {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    },
  };
}

test("video is muted, looping, controllable and starts by itself without reduced motion", async () => {
  const view = await mount(false);
  try {
    expect(view.element.getAttribute("src")).toBe(video.src);
    expect(view.element.getAttribute("poster")).toBe("bundled:poster.png");
    expect(view.element.getAttribute("aria-label")).toBe("Editing a clip");
    expect(view.element.hasAttribute("controls")).toBe(true);
    expect(view.element.muted).toBe(true);
    expect(view.element.loop).toBe(true);
    expect(view.element.autoplay).toBe(true);
    expect(view.element.getAttribute("preload")).toBe("metadata");
  } finally {
    await view.close();
  }
});

test("reduced motion shows the poster and never starts playback by itself", async () => {
  const view = await mount(true);
  try {
    expect(view.element.autoplay).toBe(false);
    expect(view.element.getAttribute("preload")).toBe("none");
    expect(view.element.hasAttribute("controls")).toBe(true);
    expect(view.element.muted).toBe(true);
  } finally {
    await view.close();
  }
});
