/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeferredContent, preloadDeferredContent } from "./deferred-content";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));

function Panel() {
  return createElement("span", null, "panel");
}

afterEach(cleanup);

describe("DeferredContent", () => {
  it("draws a preloaded screen on the first frame", async () => {
    const load = vi.fn(() => Promise.resolve(Panel));
    await preloadDeferredContent(load);

    render(<DeferredContent load={load} testID="panel" />);

    expect(screen.getByText("panel")).toBeTruthy();
    expect(screen.queryByTestId("panel-loading")).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed preload to be fetched again when the screen opens", async () => {
    const load = vi
      .fn<() => Promise<typeof Panel>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(Panel);
    await preloadDeferredContent(load);

    render(<DeferredContent load={load} />);

    expect(await screen.findByText("panel")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
