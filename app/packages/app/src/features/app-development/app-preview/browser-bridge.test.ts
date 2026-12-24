import { afterEach, describe, expect, it, vi } from "vitest";
import { getStudioPreviewBridge } from "./browser-bridge";

const fixture = vi.hoisted(() => ({
  desktopHost: null as null | { clientPreview: object },
  hostedBridge: vi.fn(() => ({ state: vi.fn() })),
  renderedBridge: vi.fn(() => ({ state: vi.fn() })),
  localHost: vi.fn(() => false),
}));

vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => fixture.desktopHost,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  registerRemotePreviewCleanup: vi.fn(),
  resolveNativeRemotePreview: vi.fn(),
}));
vi.mock("@/utils/local-preview-origin", () => ({ isLocalPreviewHost: fixture.localHost }));
vi.mock("./hosted-bridge", () => ({ createHostedStudioBridge: fixture.hostedBridge }));
vi.mock("./hosted-rendered-bridge", () => ({
  createHostedRenderedStudioBridge: fixture.renderedBridge,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  fixture.desktopHost = null;
  fixture.hostedBridge.mockClear();
  fixture.renderedBridge.mockClear();
  fixture.localHost.mockClear();
});

describe("Studio browser preview publication", () => {
  it("opens the rendered route on Studio while keeping the DOM route closed", () => {
    vi.stubGlobal("window", { location: { origin: "https://app.lyrestudio.net" } });
    expect(getStudioPreviewBridge()).toBe(fixture.renderedBridge.mock.results[0]?.value);
    expect(fixture.hostedBridge).not.toHaveBeenCalled();
    expect(fixture.renderedBridge).toHaveBeenCalledOnce();
    expect(fixture.localHost).not.toHaveBeenCalled();
  });

  it("retains the installed desktop bridge on the public origin", () => {
    const clientPreview = { state: vi.fn() };
    fixture.desktopHost = { clientPreview };
    vi.stubGlobal("window", { location: { origin: "https://app.lyrestudio.net" } });
    expect(getStudioPreviewBridge()).toBe(clientPreview);
    expect(fixture.hostedBridge).not.toHaveBeenCalled();
    expect(fixture.renderedBridge).not.toHaveBeenCalled();
  });
});
