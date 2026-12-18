import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { ResponseReportButton as WebResponseReportButton } from "./response-report-button";
import { ResponseReportButton as PhoneResponseReportButton } from "./response-report-button.native";

vi.mock("./report-button", () => ({
  SafetyReportButton: ({ getContent }: { getContent: () => string }) => (
    <button type="button">Report AI response: {getContent()}</button>
  ),
}));

test.each([
  ["desktop and web", WebResponseReportButton, ""],
  ["iOS and Android", PhoneResponseReportButton, "Report AI response: the reply"],
])("chat replies on %s", async (_platform, Button, expected) => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Button getContent={() => "the reply"} />));
    expect(container.textContent).toBe(expected);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});
