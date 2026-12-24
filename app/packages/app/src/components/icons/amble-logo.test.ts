import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/navigation/branding/logo", () => ({
  AmbleLogo: ({ size, color }: { size?: number; color?: string }) =>
    React.createElement("img", {
      "aria-label": "Amble",
      "data-size": size,
      "data-color": color,
    }),
}));

import { AmbleLogo } from "@/features/navigation/branding/logo";
import { AMBLE_LOCKUP_HEIGHT, AmbleLockup, AmbleLogo as ExportedAmbleLogo } from "./amble-logo";

describe("upstream logo exports", () => {
  it("keep rendering the Amble mark, never upstream artwork", () => {
    expect(ExportedAmbleLogo).toBe(AmbleLogo);

    const markup = renderToStaticMarkup(
      React.createElement(AmbleLogo, { size: 24, color: "#123456" }),
    );
    expect(markup).toContain('aria-label="Amble"');
    expect(markup).toContain('data-size="24"');
    expect(markup).toContain('data-color="#123456"');
  });

  it("renders the lockup as the Amble mark at the requested height and colour", () => {
    const markup = renderToStaticMarkup(
      React.createElement(AmbleLockup, { height: 22, color: "#123456" }),
    );
    expect(markup).toContain('aria-label="Amble"');
    expect(markup).toContain('data-size="22"');
    expect(markup).toContain('data-color="#123456"');

    const defaultMarkup = renderToStaticMarkup(React.createElement(AmbleLockup, {}));
    expect(defaultMarkup).toContain('data-size="22"');
    expect(AMBLE_LOCKUP_HEIGHT).toBe(144);
  });
});
