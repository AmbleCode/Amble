import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { loadReleaseDownloads, type ExtensionDownloads } from "./release-downloads";
import { useReleaseDownloads } from "./use-release-downloads";

vi.mock("./release-downloads", () => ({ loadReleaseDownloads: vi.fn() }));

test("hidden panels cancel discovery, ignore late results and retry without losing accepted downloads", async () => {
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  let finish!: (value: ExtensionDownloads) => void;
  const loader = vi.mocked(loadReleaseDownloads).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let refresh!: () => void;
  function Fixture() {
    const state = useReleaseDownloads();
    refresh = state.refresh;
    return (
      <span>
        {JSON.stringify({
          downloads: state.downloads,
          unavailable: state.unavailable,
          checked: state.checked,
        })}
      </span>
    );
  }
  const render = (visible: boolean) =>
    act(async () =>
      root.render(
        <PanelVisibilityProvider visible={visible}>
          <Fixture />
        </PanelVisibilityProvider>,
      ),
    );
  const accepted = {
    "amble-teams": { url: "published", sha256: "fixture", checksums: "fixture" },
  };
  try {
    await render(false);
    expect(loader).not.toHaveBeenCalled();
    expect(container.textContent).toContain('"checked":false');
    await render(true);
    const signal = loader.mock.calls[0][0];
    await render(false);
    expect(signal.aborted).toBe(true);
    await act(async () => finish(accepted));
    expect(container.textContent).not.toContain("published");
    loader.mockResolvedValueOnce(accepted);
    await render(true);
    expect(container.textContent).toContain("published");
    expect(container.textContent).toContain('"checked":true');
    loader.mockRejectedValueOnce(new Error("offline"));
    await act(async () => refresh());
    expect(container.textContent).toContain('"unavailable":true');
    expect(container.textContent).toContain("published");
    loader.mockResolvedValueOnce({});
    await act(async () => refresh());
    expect(container.textContent).not.toContain("published");
    expect(container.textContent).toContain('"unavailable":false');
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  }
});
