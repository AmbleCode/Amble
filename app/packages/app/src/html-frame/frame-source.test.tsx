// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { useFrameSource, type FrameSource } from "./frame-source";
import type { HtmlFrameProps } from "./types";

const bridge = vi.hoisted(() => ({
  current: undefined as
    | undefined
    | {
        create: (html: string, options?: { network?: boolean }) => Promise<string | null>;
        release: (url: string) => Promise<void>;
      },
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => (bridge.current ? { isolatedFrame: bridge.current } : null),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(document: string, props: Partial<HtmlFrameProps> = {}) {
  const callbacks = createRef<HtmlFrameProps>() as { current: HtmlFrameProps | null };
  callbacks.current = { html: document, ...props } as HtmlFrameProps;
  let seen: FrameSource | null = null;
  function Probe({ value }: { value: string }) {
    seen = useFrameSource(value, callbacks as never);
    return null;
  }
  const root = createRoot(globalThis.document.createElement("div"));
  await act(async () => root.render(<Probe value={document} />));
  return { root, Probe, source: () => seen };
}

describe("useFrameSource", () => {
  it("keeps srcdoc where no desktop frame exists", async () => {
    bridge.current = undefined;
    const { source } = await mount("<p>a</p>");
    expect(source()).toEqual({ srcDoc: "<p>a</p>" });
  });

  it("frames the desktop address, closed to web requests by default, and releases it", async () => {
    const release = vi.fn(async () => {});
    const create = vi.fn(async () => "paseo://app/isolated-frame/one");
    bridge.current = { create, release };
    const { root, source } = await mount("<p>a</p>");
    expect(source()).toEqual({ src: "paseo://app/isolated-frame/one" });
    expect(create).toHaveBeenCalledWith("<p>a</p>", { network: false });
    await act(async () => root.unmount());
    expect(release).toHaveBeenCalledWith("paseo://app/isolated-frame/one");
  });

  it("asks for the network when the plugin declared domains", async () => {
    const create = vi.fn(async () => "paseo://app/isolated-frame/two");
    bridge.current = { create, release: async () => {} };
    await mount("<p>c</p>", { csp: { resourceDomains: ["https://example.com"] } });
    expect(create).toHaveBeenCalledWith("<p>c</p>", { network: true });
  });

  it("falls back to srcdoc when the desktop says it is not needed", async () => {
    bridge.current = { create: async () => null, release: async () => {} };
    const { source } = await mount("<p>b</p>");
    expect(source()).toEqual({ srcDoc: "<p>b</p>" });
  });
});
